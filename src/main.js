// ─────────────────────────────────────────────────────────────────────────────
// THE INVERTED SEA — an explorable level inside an air pocket beneath the ocean.
//
//   • WATER IS THE CEILING (y = 24 m): a living surface shader with waves,
//     sun glint and Snell's window. All marine life lives up there and is seen
//     from below, backlit — whale, whale-shark, sharks, mantas, turtles and
//     two boid schools of reef fish.
//   • AIR IS BELOW: you explore a dry seabed valley — canyon, coral gardens,
//     kelp forest, pink grotto, seagrass meadow — lit by caustics focused by
//     the waves overhead and cut by volumetric god rays.
//   • Inverted physics everywhere: drips rain DOWN from the ceiling, bubbles
//     rise from floor vents UP to it, marine snow drifts through the shafts,
//     and jellyfish drift in open air. Electric eels hunt the tide pools and
//     throw visible lightning arcs.
//
// Reference art direction: public/reference/ref1..ref5 (coral reef, shark
// lagoon, deep canyon, pink grotto, kelp forest).
// ─────────────────────────────────────────────────────────────────────────────
import * as THREE from 'three';
import {
  rng, rand, pick, clamp, lerp, smoothstep, fbm,
  detailTexture, kelpTexture, seaFanTexture, glowSprite, brainCoralTexture,
  branchingCoralGeometry, plateCoralGeometry, brainCoralGeometry,
  tubeSpongeGeometry, anemoneGeometry, kelpBladeGeometry, grassBladeGeometry,
  roughen, applyCaustics, applySway,
} from './utils.js';
import {
  createShark, createWhale, createWhaleShark, createManta, createTurtle,
  BoidSchool, ElectricEel, createJellyDrifter,
} from './creatures.js';

const CEILING_Y = 24;
const WORLD_R = 108;

// ── Renderer / scene / camera ─────────────────────────────────────────────────
const container = document.getElementById('app');
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.8));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.18;
renderer.outputColorSpace = THREE.SRGBColorSpace;
container.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x14424f, 0.0040);
const camera = new THREE.PerspectiveCamera(66, innerWidth / innerHeight, 0.1, 900);

const SUN_POS = new THREE.Vector3(55, 95, -40);
const SUN_DIR_TO_SUN = SUN_POS.clone().normalize();

// ── Lights ────────────────────────────────────────────────────────────────────
scene.add(new THREE.HemisphereLight(0x9fd8e8, 0x4d6252, 0.85));
const sun = new THREE.DirectionalLight(0xfff1d6, 2.7);
sun.position.copy(SUN_POS);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -115; sun.shadow.camera.right = 115;
sun.shadow.camera.top = 115; sun.shadow.camera.bottom = -115;
sun.shadow.camera.near = 20; sun.shadow.camera.far = 260;
sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.5;
scene.add(sun); scene.add(sun.target);

const grottoLight = new THREE.PointLight(0xff6fa5, 340, 85, 1.9);
grottoLight.position.set(-52, 10, 52); scene.add(grottoLight);
const kelpLight = new THREE.PointLight(0xffe9a8, 250, 90, 1.9);
kelpLight.position.set(52, 15, -48); scene.add(kelpLight);
const canyonLight = new THREE.PointLight(0x3fa7c9, 150, 70, 1.9);
canyonLight.position.set(0, 3, -6); scene.add(canyonLight);

// Materials that receive a uTime uniform from shader injections
const timedMaterials = [];
function timed(mat) { timedMaterials.push(mat); return mat; }

// ── Background dome: deep ocean above the ceiling, misty air-pocket below ────
{
  const domeMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { uSunDir: { value: SUN_DIR_TO_SUN }, uTime: { value: 0 } },
    vertexShader: `
      varying vec3 vDir;
      void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `
      varying vec3 vDir; uniform vec3 uSunDir; uniform float uTime;
      void main(){
        float h = vDir.y;
        vec3 zenith = vec3(0.30, 0.72, 0.88);
        vec3 oceanMid = vec3(0.05, 0.34, 0.48);
        vec3 horizon = vec3(0.075, 0.26, 0.31);
        vec3 below = vec3(0.03, 0.13, 0.16);
        vec3 col = h > 0.0 ? mix(horizon, mix(oceanMid, zenith, pow(h, 0.7)), smoothstep(0.0, 0.55, h))
                           : mix(horizon, below, smoothstep(0.0, -0.5, h));
        float sunGlow = pow(max(dot(normalize(vDir), uSunDir), 0.0), 10.0);
        col += vec3(1.0, 0.95, 0.8) * sunGlow * 0.55;
        float shimmer = sin(vDir.x * 40.0 + uTime * 0.7) * sin(vDir.z * 35.0 - uTime * 0.5);
        col += vec3(0.04, 0.08, 0.09) * shimmer * smoothstep(0.15, 0.9, h);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(420, 32, 20), domeMat);
  dome.renderOrder = -10; dome.frustumCulled = false;
  dome.userData.mat = domeMat;
  scene.add(dome);
  scene.userData.domeMat = domeMat;
}

// ── Terrain height field ──────────────────────────────────────────────────────
const canyonX = (z) => 16 * Math.sin(z * 0.022) + 6 * Math.sin(z * 0.006);
const gauss = (x, z, cx, cz, r) => { const dx = x - cx, dz = z - cz; return Math.exp(-(dx * dx + dz * dz) / (2 * r * r)); };

function baseHeight(x, z) {
  let h = fbm(x * 0.018 + 7, z * 0.018 + 3, 4) * 7.0 - 3.2 + fbm(x * 0.09, z * 0.09, 3) * 1.1;
  // the canyon: a winding trench running north–south through the middle
  const d = Math.abs(x - canyonX(z));
  const cf = Math.exp(-(d * d) / (2 * 11 * 11));
  h -= 8.5 * cf * (0.75 + 0.45 * fbm(z * 0.05, x * 0.02, 3));
  // raised reef / kelp / grotto terraces + southern overlook bank
  h += 3.4 * gauss(x, z, -52, -38, 27);
  h += 2.4 * gauss(x, z, 52, -48, 25);
  h += 2.8 * gauss(x, z, -52, 52, 25);
  h += 3.6 * gauss(x, z, 0, 66, 21);
  // seagrass flats: flatten toward a gentle sandy plain
  const mw = gauss(x, z, 54, 52, 27);
  h = lerp(h, 0.3 + fbm(x * 0.06 + 4, z * 0.06, 3) * 0.9, mw * 0.72);
  // enclosing rim mountains so the valley feels like a place, not a disc
  const r = Math.hypot(x, z);
  h += smoothstep(88, 118, r) * (6 + fbm(x * 0.03, z * 0.03, 4) * 11);
  return h;
}

// tide pools (water that fell from the ceiling and gathered below)
const POOLS = [
  { x: canyonX(-22), z: -22, r: 6.0 },
  { x: canyonX(14), z: 14, r: 5.2 },
  { x: canyonX(46), z: 46, r: 4.4 },
  { x: -36, z: -16, r: 4.2 },
  { x: -60, z: 38, r: 3.6 },
];
for (const p of POOLS) p.y = baseHeight(p.x, p.z) + 0.55;

function getHeight(x, z) {
  let h = baseHeight(x, z);
  for (const p of POOLS) {
    const d = Math.hypot(x - p.x, z - p.z);
    if (d < p.r * 1.7) {
      const f = 1 - smoothstep(p.r * 0.5, p.r * 1.7, d);
      h = lerp(h, p.y - 0.62, f * 0.94);
    }
  }
  return h;
}
function slopeAt(x, z) {
  const e = 1.4;
  const dx = getHeight(x + e, z) - getHeight(x - e, z);
  const dz = getHeight(x, z + e) - getHeight(x, z - e);
  return Math.hypot(dx, dz) / (2 * e);
}
const groundYForEel = (x, z) => {
  let y = getHeight(x, z);
  for (const p of POOLS) if (Math.hypot(x - p.x, z - p.z) < p.r + 0.5) y = Math.max(y, p.y - 0.12);
  return y;
};

// ── Terrain mesh with painted biomes + caustics ───────────────────────────────
{
  const SIZE = 250, SEG = 196;
  const geo = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const cSand = new THREE.Color(0xcdbb92), cSandWet = new THREE.Color(0x9aa87e);
  const cRock = new THREE.Color(0x5f6d74), cRockDark = new THREE.Color(0x3d4c55);
  const cAlgae = new THREE.Color(0x4f7038), cKelpFloor = new THREE.Color(0x5a5a34);
  const cRubble = new THREE.Color(0xc98a7a), cPinkRock = new THREE.Color(0x9a7a80);
  const tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const h = getHeight(x, z);
    pos.setY(i, h);
    const sl = slopeAt(x, z);
    const n = fbm(x * 0.05, z * 0.05, 3), n2 = fbm(x * 0.16 + 9, z * 0.16, 3);
    tmp.copy(cSand).lerp(cSandWet, smoothstep(0.35, 0.75, n2));
    tmp.lerp(cRock, smoothstep(0.45, 0.95, sl));
    tmp.lerp(cRockDark, smoothstep(0.5, 0.95, Math.exp(-Math.pow(Math.abs(x - canyonX(z)), 2) / (2 * 13 * 13))) * smoothstep(0.3, 0.8, sl));
    tmp.lerp(cAlgae, smoothstep(0.6, 0.8, n2) * (1 - smoothstep(0.9, 1.4, sl)) * 0.55);
    tmp.lerp(cKelpFloor, gauss(x, z, 52, -48, 26) * 0.6);
    tmp.lerp(cRubble, gauss(x, z, -52, -38, 30) * smoothstep(0.58, 0.78, n) * 0.6);
    tmp.lerp(cPinkRock, gauss(x, z, -52, 52, 28) * smoothstep(0.4, 0.9, sl) * 0.55);
    // wet darkening around pools
    for (const p of POOLS) {
      const d = Math.hypot(x - p.x, z - p.z);
      if (d < p.r + 2.4) tmp.multiplyScalar(0.72 + 0.28 * smoothstep(p.r, p.r + 2.4, d));
    }
    colors[i * 3] = tmp.r; colors[i * 3 + 1] = tmp.g; colors[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const detail = detailTexture(); detail.repeat.set(58, 58);
  const mat = timed(applyCaustics(new THREE.MeshStandardMaterial({
    vertexColors: true, map: detail, roughness: 0.94, metalness: 0.0,
  }), 0.5, 0.05));
  const terrain = new THREE.Mesh(geo, mat);
  terrain.receiveShadow = true;
  scene.add(terrain);
}

// ── THE WATER CEILING — surface shader seen from below ────────────────────────
const waterUniforms = { uTime: { value: 0 }, uSunDir: { value: SUN_DIR_TO_SUN } };
{
  const geo = new THREE.PlaneGeometry(340, 340, 72, 72);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
    uniforms: waterUniforms,
    vertexShader: `
      uniform float uTime;
      varying vec3 vWorld;
      float waveH(vec2 p, float t){
        return sin(p.x*0.11 + t*0.9)*0.34 + sin(p.y*0.13 - t*0.7)*0.28
             + sin((p.x+p.y)*0.045 + t*0.5)*0.5 + sin(length(p)*0.075 - t*0.8)*0.24;
      }
      void main(){
        vec3 pos = position;
        pos.z += waveH(pos.xy, uTime);
        vec4 wp = modelMatrix * vec4(pos, 1.0);
        vWorld = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: `
      uniform float uTime; uniform vec3 uSunDir;
      varying vec3 vWorld;
      float waveH(vec2 p, float t){
        return sin(p.x*0.11 + t*0.9)*0.34 + sin(p.y*0.13 - t*0.7)*0.28
             + sin((p.x+p.y)*0.045 + t*0.5)*0.5 + sin(length(p)*0.075 - t*0.8)*0.24;
      }
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
      float vnoise(vec2 p){
        vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
        return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y);
      }
      float fbm2(vec2 p){ float s=0.0, a=0.5; for(int i=0;i<4;i++){ s+=a*vnoise(p); p*=2.03; a*=0.5; } return s; }
      void main(){
        vec2 p = vWorld.xz;
        float t = uTime;
        float e = 0.6;
        float h  = waveH(p, t);
        float hx = waveH(p + vec2(e,0.0), t);
        float hz = waveH(p + vec2(0.0,e), t);
        vec3 n = normalize(vec3(-(hx-h)/e*0.32, 1.0, -(hz-h)/e*0.32));
        vec3 V = normalize(vWorld - cameraPosition);       // camera → surface
        float upCos = clamp(-V.y, 0.0, 1.0);               // 1 = looking straight up
        // Snell's window: bright disc where rays escape (critical angle 48.6°, cos≈0.66)
        float snell = smoothstep(0.60, 0.71, upCos + (n.x + n.z) * 0.035);
        float fres = pow(1.0 - clamp(dot(-V, n), 0.0, 1.0), 3.0);
        // outside the window: total internal reflection — a rippling mirror of the depths below
        vec3 mirror = mix(vec3(0.02,0.20,0.29), vec3(0.06,0.34,0.42), fbm2(p*0.045 + vec2(t*0.12, -t*0.09)));
        mirror *= 0.8 + 0.45 * fbm2(p*0.13 - vec2(t*0.2));
        // inside the window: the whole sky compressed into a bright disc
        vec3 sky = mix(vec3(0.30,0.68,0.82), vec3(0.78,0.96,1.0), upCos);
        sky *= 0.92 + 0.16 * vnoise(p*0.35 + t*0.25);
        vec3 col = mix(mirror, sky, snell);
        // sun glint + sparkle through wave facets
        vec3 R = reflect(V, n);
        float spec = pow(max(dot(R, uSunDir), 0.0), 240.0) * 2.6 + pow(max(dot(R, uSunDir), 0.0), 20.0) * 0.30;
        float sparkle = smoothstep(0.80, 0.97, vnoise(p*1.5 + vec2(t*0.9, -t*0.7)));
        col += vec3(1.0, 0.97, 0.88) * (spec * (0.35 + 0.65*snell) + sparkle * 0.35);
        float alpha = mix(0.86, 0.32, snell);
        alpha = mix(alpha, 0.96, fres * 0.55);
        alpha = clamp(alpha + sparkle * 0.15, 0.0, 0.97);
        alpha *= 1.0 - smoothstep(118.0, 166.0, length(p)); // dissolve into the dome at the rim
        gl_FragColor = vec4(col, alpha);
      }`,
  });
  const ceiling = new THREE.Mesh(geo, mat);
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.y = CEILING_Y;
  ceiling.renderOrder = 20;
  ceiling.frustumCulled = false;
  scene.add(ceiling);
}

// ── Tide-pool water discs ─────────────────────────────────────────────────────
const poolUniforms = { uTime: { value: 0 } };
for (const p of POOLS) {
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false,
    uniforms: poolUniforms,
    vertexShader: `varying vec2 vUv; varying vec3 vWorld;
      void main(){ vUv = uv; vec4 wp = modelMatrix * vec4(position,1.0); vWorld = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp; }`,
    fragmentShader: `
      uniform float uTime; varying vec2 vUv; varying vec3 vWorld;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
      float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
      void main(){
        vec2 p = vWorld.xz;
        float t = uTime;
        float ripple = vnoise(p*2.2 + vec2(t*0.7, t*0.4)) * 0.6 + vnoise(p*5.0 - vec2(t*1.1)) * 0.4;
        vec3 V = normalize(cameraPosition - vWorld);
        float fres = pow(1.0 - clamp(V.y, 0.0, 1.0), 2.0);
        vec3 deep = vec3(0.03, 0.22, 0.26);
        vec3 skyc = vec3(0.45, 0.80, 0.88);
        vec3 col = mix(deep, skyc, 0.25 + fres * 0.65);
        col += vec3(0.5, 0.9, 0.95) * smoothstep(0.72, 0.95, ripple) * 0.5;
        float edge = smoothstep(0.5, 0.40, length(vUv - 0.5));
        gl_FragColor = vec4(col, 0.92 * edge);
      }`,
  });
  const disc = new THREE.Mesh(new THREE.CircleGeometry(p.r * 0.98, 36), mat);
  disc.rotation.x = -Math.PI / 2;
  disc.position.set(p.x, p.y, p.z);
  disc.renderOrder = 6;
  scene.add(disc);
}

// ── God rays: volumetric shafts falling from the surface ──────────────────────
const godRays = new THREE.Group(); scene.add(godRays);
const rayUniforms = { uTime: { value: 0 }, uIntensity: { value: 1.0 } };
{
  const rayMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending, fog: false,
    uniforms: rayUniforms,
    vertexShader: `
      varying vec2 vUv; varying vec3 vN; varying vec3 vW;
      void main(){ vUv = uv; vN = normalize(mat3(modelMatrix) * normal);
        vec4 wp = modelMatrix * vec4(position,1.0); vW = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp; }`,
    fragmentShader: `
      uniform float uTime; uniform float uIntensity;
      varying vec2 vUv; varying vec3 vN; varying vec3 vW;
      void main(){
        vec3 V = normalize(cameraPosition - vW);
        float facing = abs(dot(normalize(vN), V));
        float edgeFade = pow(facing, 1.4);
        float vertFade = smoothstep(0.0, 0.30, vUv.y) * smoothstep(1.0, 0.55, vUv.y);
        float bands = 0.82 + 0.18 * sin(vUv.y * 26.0 - uTime * 1.6 + sin(vW.x*0.15)*2.0);
        float flicker = 0.78 + 0.22 * sin(uTime * 0.6 + vW.x * 0.08 + vW.z * 0.11);
        float a = edgeFade * vertFade * bands * flicker * 0.16 * uIntensity;
        gl_FragColor = vec4(vec3(0.55, 0.85, 0.92), a);
      }`,
  });
  const rayDir = SUN_POS.clone().multiplyScalar(-1).normalize(); // pointing down-ish
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), rayDir.clone().negate());
  const spots = [
    [14, -8, 3.2], [26, -20, 2.2], [-6, 6, 2.6], [4, 22, 1.8],
    [38, 8, 2.8], [-24, -30, 2.0], [18, 38, 1.6], [-16, 34, 2.3],
  ];
  for (const [x, z, r] of spots) {
    const len = 30;
    const geo = new THREE.CylinderGeometry(r * 0.45, r, len, 18, 1, true);
    const cone = new THREE.Mesh(geo, rayMat);
    const top = new THREE.Vector3(x, CEILING_Y - 0.5, z);
    const center = top.clone().addScaledVector(rayDir, len / 2);
    cone.position.copy(center);
    cone.quaternion.copy(q);
    cone.renderOrder = 15;
    cone.frustumCulled = false;
    godRays.add(cone);
  }
}

// ── Vegetation & reef construction (instanced) ────────────────────────────────
const dummy = new THREE.Object3D();
function buildInstanced(geo, mat, placements, { shadow = false } = {}) {
  const mesh = new THREE.InstancedMesh(geo, mat, placements.length);
  placements.forEach((pl, i) => {
    dummy.position.copy(pl.pos);
    dummy.rotation.set(pl.rot?.x || 0, pl.rot?.y || 0, pl.rot?.z || 0);
    dummy.scale.copy(pl.scale);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    if (pl.color) mesh.setColorAt(i, pl.color);
  });
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.castShadow = shadow; mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  scene.add(mesh);
  return mesh;
}
function jitterColor(hex, spread = 0.08) {
  const c = new THREE.Color(hex);
  c.offsetHSL(rand(-0.02, 0.02), rand(-0.06, 0.06), rand(-spread, spread));
  return c;
}
function scatterInZone(cx, cz, radius, count, { minSlope = 0, maxSlope = 1.2, gaussian = false } = {}) {
  const out = [];
  let guard = 0;
  while (out.length < count && guard++ < count * 30) {
    let x, z;
    if (gaussian) {
      const a = rand(0, Math.PI * 2), rr = Math.abs(rand(-1, 1)) * radius;
      x = cx + Math.cos(a) * rr; z = cz + Math.sin(a) * rr;
    } else {
      const a = rand(0, Math.PI * 2), rr = Math.sqrt(rng()) * radius;
      x = cx + Math.cos(a) * rr; z = cz + Math.sin(a) * rr;
    }
    if (Math.hypot(x, z) > WORLD_R) continue;
    const sl = slopeAt(x, z);
    if (sl < minSlope || sl > maxSlope) continue;
    // keep pools clear
    if (POOLS.some(p => Math.hypot(x - p.x, z - p.z) < p.r + 0.8)) continue;
    out.push({ x, z });
  }
  return out;
}
const stdMat = (opts) => new THREE.MeshStandardMaterial(Object.assign({ roughness: 0.85, metalness: 0.0 }, opts));

// ── Rocks (canyon walls, reef rubble, pool rings, grotto) ─────────────────────
{
  const rockGeo = roughen(new THREE.IcosahedronGeometry(1, 2), 0.34, 1.4, 3);
  const rockMat = timed(applyCaustics(stdMat({ roughness: 0.95 }), 0.22, 0.07));
  const placements = [];
  const addRock = (x, z, s, colorHex) => {
    placements.push({
      pos: new THREE.Vector3(x, getHeight(x, z) + s * 0.25, z),
      rot: { y: rand(0, 6.28), z: rand(-0.2, 0.2) },
      scale: new THREE.Vector3(s * rand(0.8, 1.4), s * rand(0.55, 0.95), s * rand(0.8, 1.3)),
      color: jitterColor(colorHex, 0.05),
    });
  };
  // canyon walls + floor boulders
  for (let i = 0; i < 110; i++) {
    const z = rand(-95, 95);
    const side = rng() < 0.5 ? -1 : 1;
    const x = canyonX(z) + side * rand(7, 20);
    addRock(x, z, rand(0.7, 3.2), 0x66727c);
  }
  for (let i = 0; i < 40; i++) addRock(canyonX(rand(-90, 90)) + rand(-6, 6), rand(-90, 90), rand(0.5, 1.8), 0x54626c);
  // reef + grotto rubble fields
  for (const s of scatterInZone(-52, -38, 32, 45)) addRock(s.x, s.z, rand(0.4, 1.6), 0x8a7a72);
  for (const s of scatterInZone(-52, 52, 28, 40)) addRock(s.x, s.z, rand(0.5, 2.2), 0x7d6f78);
  for (const s of scatterInZone(52, -48, 26, 35)) addRock(s.x, s.z, rand(0.5, 2.0), 0x5d6250);
  // pool rings (wet boulders the eels slide over)
  for (const p of POOLS) for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + rand(-0.2, 0.2);
    addRock(p.x + Math.cos(a) * (p.r + rand(0.3, 1.2)), p.z + Math.sin(a) * (p.r + rand(0.3, 1.2)), rand(0.5, 1.3), 0x4d5a60);
  }
  // general valley scatter
  for (const s of scatterInZone(0, 0, 100, 70, { gaussian: true })) addRock(s.x, s.z, rand(0.4, 2.4), 0x66727c);
  buildInstanced(rockGeo, rockMat, placements, { shadow: true });

  // hero arch in the pink grotto + canyon pillars
  const archMat = timed(applyCaustics(stdMat({ color: 0x6f7b84, roughness: 0.95 }), 0.2, 0.06));
  const archGeo = roughen(new THREE.TorusGeometry(7.5, 2.1, 12, 26, Math.PI), 0.5, 0.8, 8);
  const arch = new THREE.Mesh(archGeo, archMat);
  arch.position.set(-54, getHeight(-54, 52) + 0.4, 50);
  arch.rotation.y = 0.7; arch.castShadow = true; arch.receiveShadow = true;
  scene.add(arch);
  for (const [px, pz, ps] of [[-46, 44, 3.4], [-63, 58, 2.8], [18, -38, 4.2], [-14, 30, 3.6], [10, 62, 3.0]]) {
    const pillar = new THREE.Mesh(roughen(new THREE.CylinderGeometry(ps * 0.55, ps, ps * 2.6, 9, 3), 0.5, 0.7, px), archMat);
    pillar.position.set(px, getHeight(px, pz) + ps * 1.1, pz);
    pillar.rotation.set(rand(-0.12, 0.12), rand(0, 3), rand(-0.12, 0.12));
    pillar.castShadow = true; pillar.receiveShadow = true;
    scene.add(pillar);
  }
}

// ── Corals ────────────────────────────────────────────────────────────────────
{
  // branching staghorn / finger corals — reef gardens (ref1) + grotto (ref4)
  const variants = [
    { geo: branchingCoralGeometry({ seed: 21, depth: 4 }), mat: timed(applyCaustics(stdMat({ roughness: 0.8 }), 0.16, 0.09)), colors: [0xc9a86a, 0xd9bd85, 0xbfae7d] },
    { geo: branchingCoralGeometry({ seed: 33, depth: 4, spread: 0.7 }), mat: stdMat({ roughness: 0.75 }), colors: [0xe56b8c, 0xef7fa2, 0xd94f78] },
    { geo: branchingCoralGeometry({ seed: 47, depth: 5, baseLen: 0.7 }), mat: stdMat({ roughness: 0.8 }), colors: [0xd95f43, 0xe87a4f, 0xc94f38] },
  ];
  const zonePlan = [
    { cx: -52, cz: -38, r: 30, counts: [34, 10, 18] },
    { cx: -52, cz: 52, r: 26, counts: [6, 30, 8] },
    { cx: 0, cz: 0, r: 0, counts: [0, 0, 0] },
  ];
  variants.forEach((v, vi) => {
    const placements = [];
    for (const zone of zonePlan) {
      for (const s of scatterInZone(zone.cx, zone.cz, zone.r, zone.counts[vi], { maxSlope: 0.9 })) {
        const sc = rand(0.9, 2.3);
        placements.push({
          pos: new THREE.Vector3(s.x, getHeight(s.x, s.z) - 0.08, s.z),
          rot: { y: rand(0, 6.28) },
          scale: new THREE.Vector3(sc, sc * rand(0.8, 1.25), sc),
          color: jitterColor(pick(v.colors)),
        });
      }
    }
    // sparse canyon colonies
    for (let i = 0; i < 10; i++) {
      const z = rand(-80, 80), x = canyonX(z) + rand(-9, 9);
      const sc = rand(0.7, 1.4);
      placements.push({
        pos: new THREE.Vector3(x, getHeight(x, z) - 0.08, z),
        rot: { y: rand(0, 6.28) }, scale: new THREE.Vector3(sc, sc, sc),
        color: jitterColor(pick(v.colors)),
      });
    }
    buildInstanced(v.geo, v.mat, placements, { shadow: true });
  });

  // plate corals (table Acropora — the wide shelves in ref1)
  {
    const placements = [];
    for (const s of scatterInZone(-52, -38, 28, 30, { maxSlope: 0.7 })) {
      const sc = rand(1.2, 2.8);
      placements.push({
        pos: new THREE.Vector3(s.x, getHeight(s.x, s.z), s.z),
        rot: { y: rand(0, 6.28), z: rand(-0.06, 0.06) },
        scale: new THREE.Vector3(sc, sc * rand(0.8, 1.1), sc),
        color: jitterColor(pick([0xb8a888, 0xcbb98e, 0xa8906a, 0xc4b490])),
      });
    }
    buildInstanced(plateCoralGeometry(3), timed(applyCaustics(stdMat({ roughness: 0.85 }), 0.18, 0.08)), placements, { shadow: true });
  }

  // brain corals
  {
    const placements = [];
    for (const s of scatterInZone(-52, -38, 30, 26, { maxSlope: 0.8 })) {
      const sc = rand(0.7, 1.9);
      placements.push({
        pos: new THREE.Vector3(s.x, getHeight(s.x, s.z) + sc * 0.18, s.z),
        rot: { y: rand(0, 6.28) },
        scale: new THREE.Vector3(sc, sc, sc),
        color: jitterColor(pick([0xffffff, 0xf2e3c2, 0xd9c9a8]), 0.04),
      });
    }
    for (const s of scatterInZone(-52, 52, 24, 10, { maxSlope: 0.8 })) {
      const sc = rand(0.6, 1.4);
      placements.push({
        pos: new THREE.Vector3(s.x, getHeight(s.x, s.z) + sc * 0.18, s.z),
        rot: { y: rand(0, 6.28) }, scale: new THREE.Vector3(sc, sc, sc),
        color: jitterColor(pick([0xffd3e2, 0xffffff]), 0.04),
      });
    }
    const mat = stdMat({ map: brainCoralTexture(), roughness: 0.9 });
    buildInstanced(brainCoralGeometry(5), mat, placements, { shadow: true });
  }

  // tube sponges
  {
    const placements = [];
    const spots = [...scatterInZone(-52, -38, 30, 30), ...scatterInZone(-52, 52, 24, 16), ...scatterInZone(52, -48, 22, 10)];
    for (const s of spots) {
      const sc = rand(0.8, 1.8);
      placements.push({
        pos: new THREE.Vector3(s.x, getHeight(s.x, s.z), s.z),
        rot: { y: rand(0, 6.28), z: rand(-0.15, 0.15) },
        scale: new THREE.Vector3(sc, sc * rand(0.8, 1.3), sc),
        color: jitterColor(pick([0xe8c547, 0x9b7ed9, 0xe8913a, 0x7fc8bc])),
      });
    }
    buildInstanced(tubeSpongeGeometry(7), stdMat({ roughness: 0.85, side: THREE.DoubleSide }), placements);
  }

  // anemones — glowing crowns in the reef, grotto and canyon shade
  {
    const placements = [];
    const spots = [
      ...scatterInZone(-52, -38, 28, 30), ...scatterInZone(-52, 52, 24, 14),
      ...scatterInZone(0, 0, 0, 0),
    ];
    for (const s of spots) {
      const sc = rand(0.8, 1.7);
      placements.push({
        pos: new THREE.Vector3(s.x, getHeight(s.x, s.z), s.z),
        rot: { y: rand(0, 6.28) }, scale: new THREE.Vector3(sc, sc, sc),
        color: jitterColor(pick([0xff8fb3, 0xa8e063, 0xb388ff, 0xffab7a])),
      });
    }
    for (let i = 0; i < 16; i++) {
      const z = rand(-85, 85), x = canyonX(z) + rand(-8, 8);
      const sc = rand(0.7, 1.3);
      placements.push({
        pos: new THREE.Vector3(x, getHeight(x, z), z),
        rot: { y: rand(0, 6.28) }, scale: new THREE.Vector3(sc, sc, sc),
        color: jitterColor(pick([0x6fe3ff, 0xff8fb3, 0xa8e063])),
      });
    }
    const mat = stdMat({ roughness: 0.5, emissive: 0x221122, emissiveIntensity: 0.6 });
    buildInstanced(anemoneGeometry(11), mat, placements);
  }

  // sea fans (gorgonians) on the reef slope + grotto walls
  {
    const fanGeo = new THREE.PlaneGeometry(2.4, 2.0, 6, 4);
    fanGeo.translate(0, 1.0, 0);
    const fp = fanGeo.attributes.position;
    for (let i = 0; i < fp.count; i++) {
      const x = fp.getX(i), y = fp.getY(i);
      fp.setZ(i, Math.sin(x * 1.4) * 0.22 * (y / 2) + Math.cos(y * 1.8) * 0.08);
    }
    fanGeo.computeVertexNormals();
    const placements = [];
    for (const s of [...scatterInZone(-58, -30, 22, 14), ...scatterInZone(-48, 48, 20, 10)]) {
      const sc = rand(0.9, 1.9);
      placements.push({
        pos: new THREE.Vector3(s.x, getHeight(s.x, s.z), s.z),
        rot: { y: rand(0, 6.28), z: rand(-0.1, 0.1) },
        scale: new THREE.Vector3(sc, sc, sc),
        color: jitterColor(pick([0xffffff, 0xffd9e2, 0xffe9c9]), 0.03),
      });
    }
    const mat = stdMat({ map: seaFanTexture(), transparent: true, alphaTest: 0.3, side: THREE.DoubleSide, roughness: 0.7 });
    buildInstanced(fanGeo, mat, placements);
  }

  // starfish + shells scattered on sand and rock (small honest details)
  {
    const star = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const rr = i % 2 === 0 ? 0.5 : 0.22;
      const x = Math.cos(a) * rr, y = Math.sin(a) * rr;
      i === 0 ? star.moveTo(x, y) : star.lineTo(x, y);
    }
    star.closePath();
    const starGeo = new THREE.ExtrudeGeometry(star, { depth: 0.07, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.04, bevelSegments: 1 });
    starGeo.rotateX(-Math.PI / 2);
    const placements = [];
    for (const s of scatterInZone(-40, -20, 55, 60, { maxSlope: 1.0 })) {
      const sc = rand(0.5, 1.2);
      placements.push({
        pos: new THREE.Vector3(s.x, getHeight(s.x, s.z) + 0.06, s.z),
        rot: { y: rand(0, 6.28) }, scale: new THREE.Vector3(sc, sc * 0.6, sc),
        color: jitterColor(pick([0xe8862e, 0xc94f7c, 0x7d6fc9, 0xd95f43])),
      });
    }
    buildInstanced(starGeo, stdMat({ roughness: 0.9 }), placements);

    const shellPlacements = [];
    for (const s of scatterInZone(20, 30, 70, 90, { gaussian: true, maxSlope: 0.5 })) {
      const sc = rand(0.25, 0.7);
      shellPlacements.push({
        pos: new THREE.Vector3(s.x, getHeight(s.x, s.z) + 0.05, s.z),
        rot: { y: rand(0, 6.28), x: rand(-0.4, 0.4) },
        scale: new THREE.Vector3(sc, sc * 0.45, sc),
        color: jitterColor(pick([0xf2e6d5, 0xe8c9d8, 0xd9c2a8])),
      });
    }
    buildInstanced(new THREE.SphereGeometry(0.5, 10, 8), stdMat({ roughness: 0.6 }), shellPlacements);
  }
}

// ── Giant kelp forest (ref5) — stipes, pneumatocysts, swaying blades ──────────
{
  const kelpMat = timed(applySway(new THREE.MeshStandardMaterial({
    map: kelpTexture(), alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.72, metalness: 0.0,
  }), 0.55, 0.85));
  const bladeGeo = kelpBladeGeometry(9, 0.9);
  const stipeMat = stdMat({ color: 0x6b5a30, roughness: 0.85 });
  const pneumatMat = stdMat({ color: 0xc9a84c, roughness: 0.5, emissive: 0x332200, emissiveIntensity: 0.4 });
  const holdfastMat = stdMat({ color: 0x4a3f28, roughness: 1.0 });

  const bladePlacements = [], stipePlacements = [], pneumatPlacements = [], holdfastPlacements = [];
  const plants = [];
  for (const s of scatterInZone(52, -48, 27, 105, { maxSlope: 0.75 })) plants.push(s);
  for (const s of scatterInZone(-30, -52, 20, 14, { maxSlope: 0.75 })) plants.push(s); // a small outpost near the reef

  for (const p of plants) {
    const gy = getHeight(p.x, p.z);
    const H = rand(11, 17.5);
    const leanX = rand(-0.14, 0.14), leanZ = rand(-0.14, 0.14);
    const topX = p.x + leanX * H * 3, topZ = p.z + leanZ * H * 3;
    stipePlacements.push({
      pos: new THREE.Vector3((p.x + topX) / 2, gy + H / 2 - 0.3, (p.z + topZ) / 2),
      rot: { x: leanZ * 1.6, z: -leanX * 1.6 },
      scale: new THREE.Vector3(1, H, 1),
      color: jitterColor(0xffffff, 0.03),
    });
    holdfastPlacements.push({
      pos: new THREE.Vector3(p.x, gy + 0.15, p.z),
      rot: { y: rand(0, 6.28) },
      scale: new THREE.Vector3(rand(0.7, 1.3), rand(0.35, 0.6), rand(0.7, 1.3)),
      color: jitterColor(0xffffff, 0.05),
    });
    const blades = 3 + Math.floor(rng() * 3);
    for (let b = 0; b < blades; b++) {
      const f = 0.35 + (b / blades) * 0.65;
      const bx = lerp(p.x, topX, f) + rand(-0.5, 0.5);
      const bz = lerp(p.z, topZ, f) + rand(-0.5, 0.5);
      const by = gy + H * f;
      bladePlacements.push({
        pos: new THREE.Vector3(bx, by - 0.4, bz),
        rot: { y: rand(0, 6.28), x: rand(-0.22, 0.22), z: rand(-0.22, 0.22) },
        scale: new THREE.Vector3(rand(0.8, 1.25), rand(0.65, 1.15), 1),
        color: jitterColor(pick([0xffffff, 0xf5eeda, 0xe8f0d0]), 0.05),
      });
      pneumatPlacements.push({
        pos: new THREE.Vector3(bx, by - 0.15, bz),
        rot: { y: rand(0, 6.28) },
        scale: new THREE.Vector3(0.22, 0.3, 0.22).multiplyScalar(rand(0.8, 1.3)),
        color: jitterColor(pick([0xffffff, 0xffe9b0]), 0.04),
      });
    }
  }
  buildInstanced(new THREE.CylinderGeometry(0.055, 0.11, 1, 6), stipeMat, stipePlacements);
  buildInstanced(bladeGeo, kelpMat, bladePlacements);
  buildInstanced(new THREE.SphereGeometry(1, 10, 8), pneumatMat, pneumatPlacements);
  buildInstanced(roughen(new THREE.IcosahedronGeometry(1, 1), 0.4, 2, 14), holdfastMat, holdfastPlacements, { shadow: true });
}

// ── Seagrass meadow + reef sand grass ─────────────────────────────────────────
{
  const grassGeo = grassBladeGeometry();
  // paint a base→tip gradient into vertex colours
  const gp = grassGeo.attributes.position;
  const gcol = new Float32Array(gp.count * 3);
  const cBase = new THREE.Color(0x2d5a26), cTip = new THREE.Color(0x9ed07a), tc = new THREE.Color();
  for (let i = 0; i < gp.count; i++) {
    tc.copy(cBase).lerp(cTip, gp.getY(i) / 1.25);
    gcol[i * 3] = tc.r; gcol[i * 3 + 1] = tc.g; gcol[i * 3 + 2] = tc.b;
  }
  grassGeo.setAttribute('color', new THREE.BufferAttribute(gcol, 3));
  const grassMat = timed(applySway(new THREE.MeshStandardMaterial({
    vertexColors: true, side: THREE.DoubleSide, roughness: 0.8,
  }), 0.16, 1.35));
  const placements = [];
  const pushGrass = (s) => placements.push({
    pos: new THREE.Vector3(s.x, getHeight(s.x, s.z) - 0.02, s.z),
    rot: { y: rand(0, 6.28), z: rand(-0.18, 0.18) },
    scale: new THREE.Vector3(1, rand(0.7, 1.5), 1),
    color: jitterColor(pick([0xffffff, 0xd8ecc8, 0xbfe3a8]), 0.05),
  });
  for (const s of scatterInZone(54, 52, 27, 1500, { maxSlope: 0.45 })) pushGrass(s);
  for (const s of scatterInZone(-52, -38, 30, 500, { maxSlope: 0.5 })) pushGrass(s);
  for (const s of scatterInZone(52, -48, 24, 350, { maxSlope: 0.6 })) pushGrass(s);
  buildInstanced(grassGeo, grassMat, placements);
}

// ── Marine life ───────────────────────────────────────────────────────────────
const marineLife = new THREE.Group(); scene.add(marineLife);
const heroes = [];   // { obj, cx, cz, rx, rz, yBase, yAmp, speed, phase, dir }
function addHero(obj, cfg) {
  marineLife.add(obj);
  heroes.push({ obj, ...cfg });
  return obj;
}
{
  const whale = createWhale(1.12);
  addHero(whale, { cx: -5, cz: -12, rx: 68, rz: 46, yBase: 29.5, yAmp: 1.6, speed: 0.045, phase: 0.4, dir: 1 });
  const whaleShark = createWhaleShark(1.0);
  addHero(whaleShark, { cx: -28, cz: -30, rx: 52, rz: 38, yBase: 27.8, yAmp: 1.2, speed: 0.06, phase: 2.2, dir: -1 });
  const sharkKelp = createShark(1.12, 0x8fa3ad);
  addHero(sharkKelp, { cx: 46, cz: -46, rx: 36, rz: 28, yBase: 27.0, yAmp: 1.0, speed: 0.11, phase: 1.1, dir: 1 });
  const sharkReef = createShark(0.92, 0x9db0b8);
  addHero(sharkReef, { cx: -50, cz: -36, rx: 44, rz: 30, yBase: 26.6, yAmp: 0.9, speed: 0.13, phase: 3.4, dir: -1 });
  const sharkLagoon = createShark(1.3, 0x7d95a5);
  addHero(sharkLagoon, { cx: 2, cz: 22, rx: 58, rz: 36, yBase: 28.4, yAmp: 1.4, speed: 0.085, phase: 5.0, dir: 1 });
  const manta1 = createManta(0.68);
  addHero(manta1, { cx: 18, cz: 30, rx: 40, rz: 28, yBase: 26.8, yAmp: 0.9, speed: 0.1, phase: 0.8, dir: -1 });
  const manta2 = createManta(0.52);
  addHero(manta2, { cx: -38, cz: 44, rx: 34, rz: 24, yBase: 27.4, yAmp: 0.8, speed: 0.12, phase: 2.9, dir: 1 });
  const turtle1 = createTurtle(1.05);
  addHero(turtle1, { cx: 48, cz: 48, rx: 30, rz: 22, yBase: 26.4, yAmp: 0.7, speed: 0.09, phase: 4.1, dir: 1 });
  const turtle2 = createTurtle(0.85);
  addHero(turtle2, { cx: -18, cz: -58, rx: 36, rz: 24, yBase: 27.2, yAmp: 0.8, speed: 0.08, phase: 1.7, dir: -1 });
  scene.userData.heroRefs = { whale, whaleShark, sharkKelp, sharkReef, sharkLagoon, manta1, manta2 };
}

// boid schools streaming through the water overhead
const schoolA = new BoidSchool(250, {
  palette: [0xffd23f, 0x3fa7ff, 0xff8c42, 0x7fe0c3, 0xff6b9d, 0xf5f0e1],
  speed: 8.5, height: 28.5, scale: 0.55,
  centerFn: (t) => new THREE.Vector3(Math.sin(t * 0.07) * 48, 28.5 + Math.sin(t * 0.11) * 1.6, -18 + Math.cos(t * 0.052) * 36),
});
marineLife.add(schoolA.mesh);
const schoolB = new BoidSchool(190, {
  palette: [0x4fc3ff, 0x7fe0ff, 0x3fa7ff, 0xbfeaff],
  speed: 10.5, height: 27.5, scale: 0.42,
  centerFn: (t) => new THREE.Vector3(46 + Math.sin(t * 0.09) * 30, 27.5 + Math.sin(t * 0.13 + 2) * 1.3, -44 + Math.cos(t * 0.075) * 26),
});
marineLife.add(schoolB.mesh);

// electric eels in the tide pools (canyon pools + reef pool)
const eels = [];
for (const idx of [0, 1, 2, 3]) {
  eels.push(new ElectricEel(marineLife, POOLS[idx], groundYForEel, { tint: idx === 3 ? 0x3a4a26 : 0x2e4a2e }));
}

// jelly drifters floating in the air pocket itself
const jellies = [];
{
  const jellySpots = [
    [-30, -20, 13, 0xff9ec7], [30, -34, 15, 0x7fe0ff], [-8, 26, 11, 0xc3a6ff],
    [44, 40, 14, 0xffb37f], [-52, 30, 12, 0xff9ec7], [12, -58, 16, 0x8fffc9],
    [-44, -52, 14, 0x7fe0ff], [58, -20, 12, 0xff9ec7], [0, 58, 13, 0xc3a6ff],
  ];
  for (const [x, z, y, col] of jellySpots) {
    const j = createJellyDrifter(col);
    const sc = rand(0.85, 1.6);
    j.scale.setScalar(sc);
    marineLife.add(j);
    jellies.push({ obj: j, cx: x, cz: z, yBase: y, r: rand(4, 9), speed: rand(0.05, 0.1) * (rng() < 0.5 ? -1 : 1), phase: rand(0, 6.28) });
  }
}

// ── Particles: marine snow, rising bubbles, ceiling drips, overhead plankton ─
const glowTex = glowSprite();
function makePoints(count, { size, color, opacity, blending = THREE.AdditiveBlending } = {}) {
  const geo = new THREE.BufferGeometry();
  const arr = new Float32Array(count * 3);
  geo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
  const mat = new THREE.PointsMaterial({
    size, map: glowTex, transparent: true, opacity, color,
    depthWrite: false, blending, sizeAttenuation: true,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false; pts.renderOrder = 18;
  scene.add(pts);
  return { pts, arr, count };
}
const VENTS = [...POOLS.map(p => ({ x: p.x, z: p.z })), { x: 52, z: -48 }, { x: -52, z: -38 }, { x: canyonX(-52), z: -52 }, { x: canyonX(30), z: 30 }];

// marine snow / dust motes drifting down through the god rays
const snow = makePoints(1300, { size: 0.17, color: 0xd8f2f8, opacity: 0.5 });
const snowVel = new Float32Array(snow.count);
for (let i = 0; i < snow.count; i++) {
  snow.arr[i * 3] = rand(-108, 108); snow.arr[i * 3 + 1] = rand(0, CEILING_Y); snow.arr[i * 3 + 2] = rand(-108, 108);
  snowVel[i] = rand(0.25, 0.7);
}
// bubbles rising from floor vents up to the ceiling
const bubbles = makePoints(240, { size: 0.24, color: 0xeafcff, opacity: 0.75 });
const bubbleVel = new Float32Array(bubbles.count);
const bubbleVent = new Uint8Array(bubbles.count);
function resetBubble(i, randomY = false) {
  const v = pick(VENTS); bubbleVent[i] = VENTS.indexOf(v);
  bubbles.arr[i * 3] = v.x + rand(-1.5, 1.5);
  bubbles.arr[i * 3 + 2] = v.z + rand(-1.5, 1.5);
  bubbles.arr[i * 3 + 1] = randomY ? rand(0, CEILING_Y - 1) : getHeight(v.x, v.z) + 0.4;
  bubbleVel[i] = rand(1.1, 2.4);
}
for (let i = 0; i < bubbles.count; i++) resetBubble(i, true);
// drips raining down from the ceiling
const drips = makePoints(170, { size: 0.26, color: 0xbfeaff, opacity: 0.65 });
const dripVel = new Float32Array(drips.count);
function resetDrip(i, randomY = false) {
  drips.arr[i * 3] = rand(-100, 100);
  drips.arr[i * 3 + 2] = rand(-100, 100);
  drips.arr[i * 3 + 1] = randomY ? rand(4, CEILING_Y) : CEILING_Y - rand(0, 1);
  dripVel[i] = rand(5.5, 9);
}
for (let i = 0; i < drips.count; i++) resetDrip(i, true);
// plankton shimmering in the water above the ceiling
const plankton = makePoints(850, { size: 0.3, color: 0x9fd8e8, opacity: 0.4 });
for (let i = 0; i < plankton.count; i++) {
  plankton.arr[i * 3] = rand(-115, 115); plankton.arr[i * 3 + 1] = rand(CEILING_Y + 1, 40); plankton.arr[i * 3 + 2] = rand(-115, 115);
}

// ── Floating labels ───────────────────────────────────────────────────────────
const labelLayer = document.getElementById('labels');
const labels = [];
function addLabel(text, getPos, cls = '') {
  const el = document.createElement('div');
  el.className = 'lbl ' + cls; el.textContent = text;
  labelLayer.appendChild(el);
  labels.push({ el, getPos });
}
const fixed = (x, y, z) => () => new THREE.Vector3(x, y, z);
addLabel('THE WATER CEILING', fixed(24, CEILING_Y + 0.4, -18), 'lbl-water');
addLabel("SNELL'S WINDOW", fixed(-16, CEILING_Y + 0.4, 10), 'lbl-water');
addLabel('CORAL GARDENS', fixed(-52, getHeight(-52, -38) + 6, -38));
addLabel('GIANT KELP FOREST', fixed(52, getHeight(52, -48) + 15, -48));
addLabel('PINK GROTTO', fixed(-52, getHeight(-52, 52) + 8, 52));
addLabel('THE DEEP CANYON', fixed(canyonX(-6), getHeight(canyonX(-6), -6) + 7, -6));
addLabel('SEAGRASS MEADOW', fixed(54, getHeight(54, 52) + 4, 52));
addLabel('ELECTRIC EEL POOL', () => new THREE.Vector3(POOLS[1].x, POOLS[1].y + 2.2, POOLS[1].z), 'lbl-eel');
addLabel('HUMPBACK WHALE', () => scene.userData.heroRefs.whale.position.clone().add(new THREE.Vector3(0, 3.4, 0)), 'lbl-life');
addLabel('WHALE SHARK', () => scene.userData.heroRefs.whaleShark.position.clone().add(new THREE.Vector3(0, 3.2, 0)), 'lbl-life');
addLabel('GREAT WHITE', () => scene.userData.heroRefs.sharkKelp.position.clone().add(new THREE.Vector3(0, 2.0, 0)), 'lbl-life');
let labelsOn = true;
const _pv = new THREE.Vector3();
function updateLabels() {
  for (const { el, getPos } of labels) {
    if (!labelsOn) { el.style.opacity = '0'; continue; }
    _pv.copy(getPos());
    const dist = camera.position.distanceTo(_pv);
    _pv.project(camera);
    const behind = _pv.z > 1 || _pv.z < -1;
    if (behind || dist > 165) { el.style.opacity = '0'; continue; }
    const x = (_pv.x * 0.5 + 0.5) * innerWidth;
    const y = (-_pv.y * 0.5 + 0.5) * innerHeight;
    el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -130%)`;
    el.style.opacity = String(clamp(1.25 - dist / 165, 0, 1));
  }
}

// ── Player: free-fly explorer in the air pocket ───────────────────────────────
const player = {
  pos: new THREE.Vector3(0, getHeight(0, 66) + 3.4, 66),
  vel: new THREE.Vector3(),
  yaw: 0.12, pitch: -0.04,
  started: false, locked: false,
};
const keys = {};
let tour = null; // { curve, lookCurve, t }
function buildTour() {
  const P = (x, yOff, z) => new THREE.Vector3(x, getHeight(x, z) + yOff, z);
  const pts = [
    P(0, 4, 66), P(-26, 6, 30), P(-44, 8, -14), P(-30, 5, -34),
    P(canyonX(6), 7, 2), P(22, 6, -24), P(44, 10, -42), P(30, 5, -8),
    P(-6, 6, 26), P(-38, 7, 44), P(-20, 4, 62), P(16, 4, 60),
  ];
  const lookPts = [
    new THREE.Vector3(0, 10, 0), new THREE.Vector3(-52, 8, -38), new THREE.Vector3(-52, 9, -38),
    new THREE.Vector3(canyonX(-30), 6, -30), new THREE.Vector3(20, 20, -30),
    new THREE.Vector3(52, 16, -48), new THREE.Vector3(52, 20, -48), new THREE.Vector3(20, 22, 0),
    new THREE.Vector3(-52, 12, 52), new THREE.Vector3(-52, 9, 52), new THREE.Vector3(0, 14, 30),
    new THREE.Vector3(54, 6, 52),
  ];
  return {
    curve: new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.35),
    lookCurve: new THREE.CatmullRomCurve3(lookPts, true, 'catmullrom', 0.35),
    t: 0,
  };
}
const _tourPos = new THREE.Vector3(), _tourLook = new THREE.Vector3();

function stopTour() {
  if (!tour) return;
  tour = null;
  document.getElementById('tourBtn')?.classList.remove('active');
  syncFromCamera();
}
function syncFromCamera() {
  player.pos.copy(camera.position);
  const e = new THREE.Euler().setFromQuaternion(camera.quaternion, 'YXZ');
  player.yaw = e.y; player.pitch = e.x;
  player.vel.set(0, 0, 0);
}

const canvas = renderer.domElement;
document.addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (e.code === 'KeyT') document.getElementById('tourBtn')?.click();
  if (e.code === 'KeyR') document.getElementById('researchBtn')?.click();
  if (e.code === 'KeyL') document.getElementById('labelsBtn')?.click();
  if (tour && ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown'].includes(e.code)) stopTour();
});
document.addEventListener('keyup', (e) => { keys[e.code] = false; });
document.addEventListener('mousemove', (e) => {
  if (!player.locked || tour) return;
  player.yaw -= e.movementX * 0.0021;
  player.pitch = clamp(player.pitch - e.movementY * 0.0021, -1.45, 1.45);
});
function lockPointer() {
  try {
    const r = canvas.requestPointerLock({ unadjustedMovement: true });
    if (r && r.catch) r.catch(() => { try { canvas.requestPointerLock(); } catch (e) { /* next click retries */ } });
  } catch (e) {
    try { canvas.requestPointerLock(); } catch (e2) { /* unsupported — touch / drag still works */ }
  }
}
canvas.addEventListener('click', () => {
  if (player.started && !player.locked && !tour && !isTouch) lockPointer();
});
document.addEventListener('pointerlockchange', () => {
  player.locked = document.pointerLockElement === canvas;
  document.getElementById('resumeHint')?.classList.toggle('show', player.started && !player.locked && !tour && !isTouch);
});
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

// touch: left joystick + drag-to-look + up/down buttons
const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
const touchState = { moveX: 0, moveY: 0, up: false, down: false, lookId: null, lastX: 0, lastY: 0 };
if (isTouch) document.body.classList.add('touch');
{
  const joy = document.getElementById('joy'), knob = document.getElementById('joyKnob');
  let joyId = null;
  const joySet = (cx, cy) => {
    const r = joy.getBoundingClientRect();
    let dx = cx - (r.left + r.width / 2), dy = cy - (r.top + r.height / 2);
    const len = Math.hypot(dx, dy), max = 42;
    if (len > max) { dx *= max / len; dy *= max / len; }
    knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
    touchState.moveX = dx / max; touchState.moveY = dy / max;
  };
  joy.addEventListener('pointerdown', (e) => { joyId = e.pointerId; joy.setPointerCapture(e.pointerId); joySet(e.clientX, e.clientY); });
  joy.addEventListener('pointermove', (e) => { if (e.pointerId === joyId) joySet(e.clientX, e.clientY); });
  const joyEnd = (e) => {
    if (e.pointerId !== joyId) return;
    joyId = null; touchState.moveX = touchState.moveY = 0;
    knob.style.transform = 'translate(-50%, -50%)';
  };
  joy.addEventListener('pointerup', joyEnd); joy.addEventListener('pointercancel', joyEnd);

  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch') return;
    touchState.lookId = e.pointerId; touchState.lastX = e.clientX; touchState.lastY = e.clientY;
    if (tour) stopTour();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerId !== touchState.lookId || tour) return;
    player.yaw -= (e.clientX - touchState.lastX) * 0.005;
    player.pitch = clamp(player.pitch - (e.clientY - touchState.lastY) * 0.005, -1.45, 1.45);
    touchState.lastX = e.clientX; touchState.lastY = e.clientY;
  });
  const lookEnd = (e) => { if (e.pointerId === touchState.lookId) touchState.lookId = null; };
  canvas.addEventListener('pointerup', lookEnd); canvas.addEventListener('pointercancel', lookEnd);

  const bindHold = (id, prop) => {
    const el = document.getElementById(id);
    el.addEventListener('pointerdown', (e) => { e.preventDefault(); touchState[prop] = true; });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(ev => el.addEventListener(ev, () => { touchState[prop] = false; }));
  };
  bindHold('upBtn', 'up'); bindHold('downBtn', 'down');
}

// ── Zones (story layer) ───────────────────────────────────────────────────────
const ZONES = [
  { name: 'Coral Gardens', cx: -52, cz: -38, r: 34, desc: 'Plate corals, staghorn thickets and brain corals bake in caustic light on a dry reef terrace. In a real ocean this reef would sit in sunlit shallows 3–15 m deep.', fact: 'Table corals maximise sun capture — the same light that paints caustic webs on this floor.' },
  { name: 'Giant Kelp Forest', cx: 52, cz: -48, r: 34, desc: 'Golden blades on gas-filled floats (pneumatocysts) rise from rocky holdfasts, swaying in a current that doesn\'t exist here. A real giant kelp can grow 45 m and half a metre a day.', fact: 'Kelp has no roots or leaves — holdfast, stipe and blade. Otters keep urchins in check; without them, forests become barrens.' },
  { name: 'Pink Grotto', cx: -52, cz: 52, r: 32, desc: 'A natural stone arch draped in pink branching coral and sea fans. The magenta glow is light scattered through the water ceiling above.', fact: 'Sea fans are gorgonian corals — colonies of tiny polyps filtering plankton from passing water.' },
  { name: 'Seagrass Meadow', cx: 54, cz: 52, r: 34, desc: 'An endless lawn of seagrass on pale sand. In the real ocean these meadows shelter young fish and bury carbon for millennia.', fact: 'Seagrass is a flowering plant, not algae — it evolved back into the sea ~100 million years ago.' },
  { name: 'Electric Eel Pools', pool: true, desc: 'Tide pools filled by drips from the ceiling. Electric eels (Electrophorus) hunt here and throw visible arcs — their real discharge reaches 860 volts, the strongest of any animal.', fact: 'Eels can hunt cooperatively, herding fish into balls and stunning them with joint shocks.' },
  { name: 'The Deep Canyon', canyon: true, desc: 'A trench cut through the valley floor where the light thins and the rock turns blue-black. Eels patrol the pools; anemones glow in the shade.', fact: 'Canyons like this funnel nutrients and shelter — in the real ocean they are highways for whales.' },
  { name: 'The Overlook', cx: 0, cz: 66, r: 26, desc: 'A sand bank at the south rim. From here the whole inversion is visible: reef, canyon and kelp forest below — and an entire ocean swimming overhead.', fact: 'Look straight up: you are seeing the sky through Snell\'s window, compressed into a 97° disc.' },
];
let currentZone = null;
function detectZone() {
  const { x, z } = player.pos;
  for (const zn of ZONES) {
    if (zn.pool) {
      if (POOLS.some(p => Math.hypot(x - p.x, z - p.z) < p.r + 4)) return zn;
    } else if (zn.canyon) {
      if (Math.abs(x - canyonX(z)) < 13 && Math.abs(z) < 80) return zn;
    } else if (Math.hypot(x - zn.cx, z - zn.cz) < zn.r) return zn;
  }
  return ZONES[6];
}
function setZoneCard(zn) {
  if (currentZone === zn) return;
  currentZone = zn;
  const card = document.getElementById('zoneCard');
  document.getElementById('zoneName').textContent = zn.name;
  document.getElementById('zoneDesc').textContent = zn.desc;
  document.getElementById('zoneFact').textContent = zn.fact;
  card.classList.remove('pop'); void card.offsetWidth; card.classList.add('pop');
}

// ── UI wiring ─────────────────────────────────────────────────────────────────
const $ = (id) => document.getElementById(id);
$('enterBtn').addEventListener('click', () => {
  $('splash').classList.add('hidden');
  player.started = true;
  syncFromCamera();
  if (!isTouch) lockPointer();
});
$('tourBtn').addEventListener('click', () => {
  if (tour) { stopTour(); return; }
  if (document.pointerLockElement) document.exitPointerLock();
  tour = buildTour();
  $('tourBtn').classList.add('active');
  $('resumeHint')?.classList.remove('show');
});
$('researchBtn').addEventListener('click', () => {
  if (document.pointerLockElement) document.exitPointerLock();
  $('researchPanel').classList.toggle('open');
  $('researchBtn').classList.toggle('active');
});
$('closeResearch').addEventListener('click', () => {
  $('researchPanel').classList.remove('open');
  $('researchBtn').classList.remove('active');
});
$('labelsBtn').addEventListener('click', () => {
  labelsOn = !labelsOn;
  $('labelsBtn').classList.toggle('active', labelsOn);
});
$('raysBtn').addEventListener('click', () => {
  godRays.visible = !godRays.visible;
  $('raysBtn').classList.toggle('active', godRays.visible);
});
$('lifeBtn').addEventListener('click', () => {
  marineLife.visible = !marineLife.visible;
  $('lifeBtn').classList.toggle('active', marineLife.visible);
});
document.querySelectorAll('.teleport').forEach(btn => {
  btn.addEventListener('click', () => {
    stopTour();
    const x = parseFloat(btn.dataset.x), z = parseFloat(btn.dataset.z);
    player.pos.set(x, getHeight(x, z) + 4, z);
    player.vel.set(0, 0, 0);
    const target = new THREE.Vector3(parseFloat(btn.dataset.lx || x), parseFloat(btn.dataset.ly || 12), parseFloat(btn.dataset.lz || z));
    const dir = target.sub(player.pos).normalize();
    player.yaw = Math.atan2(-dir.x, -dir.z);
    player.pitch = Math.asin(clamp(dir.y, -1, 1));
    if (player.started && !isTouch) $('resumeHint')?.classList.add('show');
  });
});
$('labelsBtn').classList.add('active');
$('raysBtn').classList.add('active');
$('lifeBtn').classList.add('active');

// ── Hero creature paths ───────────────────────────────────────────────────────
const _hp = new THREE.Vector3(), _hp2 = new THREE.Vector3(), _hv = new THREE.Vector3(), _hv2 = new THREE.Vector3();
function heroPos(h, t, out) {
  const a = t * h.speed * h.dir + h.phase;
  out.set(h.cx + Math.cos(a) * h.rx, h.yBase + Math.sin(t * 0.21 + h.phase * 2) * h.yAmp, h.cz + Math.sin(a) * h.rz);
  return out;
}
function updateHeroes(t) {
  for (const h of heroes) {
    heroPos(h, t, _hp); heroPos(h, t + 0.18, _hp2);
    h.obj.position.copy(_hp);
    _hv.copy(_hp2).sub(_hp); _hv2.copy(_hv);
    h.obj.lookAt(_hp2.x, _hp2.y, _hp2.z);
    // banking into turns
    heroPos(h, t + 0.5, _hp2);
    const ax = (_hp2.x - _hp.x) - _hv.x, az = (_hp2.z - _hp.z) - _hv.z;
    const bank = clamp((_hv.x * az - _hv.z * ax) * 0.4, -0.55, 0.55);
    h.obj.rotateZ(bank * h.dir * -1);
    h.obj.userData.update?.(t);
  }
}

// ── Main loop ─────────────────────────────────────────────────────────────────
const clock = new THREE.Clock();
let elapsed = 0, hudTimer = 0;
const _fwd = new THREE.Vector3(), _right = new THREE.Vector3(), _move = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  elapsed += dt;
  const t = elapsed;

  // shader clocks
  waterUniforms.uTime.value = t;
  poolUniforms.uTime.value = t;
  rayUniforms.uTime.value = t;
  scene.userData.domeMat.uniforms.uTime.value = t;
  for (const m of timedMaterials) if (m.userData.uTime) m.userData.uTime.value = t;

  // life
  if (marineLife.visible) {
    updateHeroes(t);
    schoolA.update(t, dt);
    schoolB.update(t, dt);
    for (const eel of eels) eel.update(t, dt);
    for (const j of jellies) {
      const a = t * j.speed + j.phase;
      j.obj.position.set(j.cx + Math.cos(a) * j.r, j.yBase + Math.sin(t * 0.4 + j.phase) * 1.1, j.cz + Math.sin(a) * j.r);
      j.obj.rotation.y = -a + (j.speed > 0 ? 0 : Math.PI);
      j.obj.userData.update?.(t);
    }
  }

  // particles
  {
    const a = snow.arr;
    for (let i = 0; i < snow.count; i++) {
      a[i * 3 + 1] -= snowVel[i] * dt;
      a[i * 3] += Math.sin(t * 0.7 + i) * dt * 0.25;
      a[i * 3 + 2] += Math.cos(t * 0.6 + i * 1.7) * dt * 0.25;
      if (a[i * 3 + 1] < 0.4) { a[i * 3 + 1] = CEILING_Y - rand(0, 2); a[i * 3] = rand(-108, 108); a[i * 3 + 2] = rand(-108, 108); }
    }
    snow.pts.geometry.attributes.position.needsUpdate = true;
  }
  {
    const a = bubbles.arr;
    for (let i = 0; i < bubbles.count; i++) {
      a[i * 3 + 1] += bubbleVel[i] * dt;
      a[i * 3] += Math.sin(t * 3 + i * 2.1) * dt * 0.7;
      a[i * 3 + 2] += Math.cos(t * 2.6 + i) * dt * 0.7;
      if (a[i * 3 + 1] > CEILING_Y - 0.6) resetBubble(i);
    }
    bubbles.pts.geometry.attributes.position.needsUpdate = true;
  }
  {
    const a = drips.arr;
    for (let i = 0; i < drips.count; i++) {
      a[i * 3 + 1] -= dripVel[i] * dt;
      if (a[i * 3 + 1] < getHeight(a[i * 3], a[i * 3 + 2]) + 0.25) resetDrip(i);
    }
    drips.pts.geometry.attributes.position.needsUpdate = true;
  }
  {
    const a = plankton.arr;
    for (let i = 0; i < plankton.count; i++) {
      a[i * 3] += Math.sin(t * 0.3 + i) * dt * 0.35;
      a[i * 3 + 1] += Math.cos(t * 0.22 + i * 1.3) * dt * 0.18;
      a[i * 3 + 2] += Math.cos(t * 0.26 + i * 0.7) * dt * 0.35;
      if (a[i * 3 + 1] < CEILING_Y + 0.8) a[i * 3 + 1] = 40;
      if (a[i * 3 + 1] > 41) a[i * 3 + 1] = CEILING_Y + 1;
    }
    plankton.pts.geometry.attributes.position.needsUpdate = true;
  }

  // camera: splash idle drift → tour → free fly
  if (!player.started) {
    const base = new THREE.Vector3(0, getHeight(0, 66) + 4.2, 66);
    camera.position.set(base.x + Math.sin(t * 0.05) * 6, base.y + Math.sin(t * 0.11) * 1.2, base.z);
    camera.lookAt(Math.sin(t * 0.04) * 20, 13, -30);
  } else if (tour) {
    tour.t = (tour.t + dt / 85) % 1;
    tour.curve.getPointAt(tour.t, _tourPos);
    tour.lookCurve.getPointAt(tour.t, _tourLook);
    camera.position.lerp(_tourPos, 1 - Math.pow(0.0015, dt)); // smooth catch-up
    const cur = new THREE.Vector3();
    camera.getWorldDirection(cur);
    const desired = _tourLook.sub(camera.position).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(cur, desired);
    const slerpQ = new THREE.Quaternion().slerp(q, 1 - Math.pow(0.002, dt)).premultiply(camera.quaternion);
    camera.quaternion.copy(slerpQ);
    syncFromCamera();
  } else {
    // input direction in yaw space
    _fwd.set(-Math.sin(player.yaw), 0, -Math.cos(player.yaw));
    _right.set(Math.cos(player.yaw), 0, -Math.sin(player.yaw));
    _move.set(0, 0, 0);
    if (keys.KeyW || keys.ArrowUp) _move.add(_fwd);
    if (keys.KeyS || keys.ArrowDown) _move.sub(_fwd);
    if (keys.KeyD || keys.ArrowRight) _move.add(_right);
    if (keys.KeyA || keys.ArrowLeft) _move.sub(_right);
    if (keys.Space || keys.KeyE || touchState.up) _move.y += 1;
    if (keys.KeyC || keys.KeyQ || touchState.down) _move.y -= 1;
    _move.x += touchState.moveX * _right.x - touchState.moveY * _fwd.x;
    _move.z += touchState.moveX * _right.z - touchState.moveY * _fwd.z;
    const boost = (keys.ShiftLeft || keys.ShiftRight) ? 2.6 : 1;
    const speed = 11 * boost;
    if (_move.lengthSq() > 0.001) {
      _move.normalize().multiplyScalar(speed);
      player.vel.lerp(_move, 1 - Math.pow(0.002, dt));
    } else {
      player.vel.multiplyScalar(Math.pow(0.002, dt));
    }
    player.pos.addScaledVector(player.vel, dt);
    // bounds: above the seabed, below the water ceiling, inside the valley
    const floorY = getHeight(player.pos.x, player.pos.z) + 1.5;
    player.pos.y = clamp(player.pos.y, floorY, CEILING_Y - 1.6);
    const rr = Math.hypot(player.pos.x, player.pos.z);
    if (rr > WORLD_R) { player.pos.x *= WORLD_R / rr; player.pos.z *= WORLD_R / rr; }
    camera.position.copy(player.pos);
    camera.quaternion.setFromEuler(new THREE.Euler(player.pitch, player.yaw, 0, 'YXZ'));
  }

  // HUD (throttled)
  hudTimer += dt;
  if (hudTimer > 0.15) {
    hudTimer = 0;
    if (player.started) {
      const belowSurface = CEILING_Y - camera.position.y;
      const aboveFloor = camera.position.y - getHeight(camera.position.x, camera.position.z);
      $('depthVal').textContent = belowSurface.toFixed(1) + ' m';
      $('altVal').textContent = aboveFloor.toFixed(1) + ' m';
      const heading = ((THREE.MathUtils.radToDeg(-player.yaw) % 360) + 360) % 360;
      const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
      $('compassVal').textContent = dirs[Math.round(heading / 45) % 8] + ' ' + Math.round(heading) + '°';
      setZoneCard(detectZone());
    }
  }

  updateLabels();
  renderer.render(scene, camera);
}

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

// first frame
camera.position.copy(player.pos);
setZoneCard(ZONES[6]);
animate();

