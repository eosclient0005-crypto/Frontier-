import * as THREE from 'three';
import {
  terrainHeight,
  WATER_CEILING_VERT, WATER_CEILING_FRAG,
  GODRAY_VERT, GODRAY_FRAG,
  CAUSTIC_INJECT_VERT_COMMON, CAUSTIC_INJECT_VERT_BODY,
  CAUSTIC_INJECT_FRAG_COMMON, CAUSTIC_INJECT_FRAG_BODY,
} from './shaders.js';

export { terrainHeight };

// ---------------------------------------------------------------------------
// WORLD METRICS — water is a ceiling at waterY, air fills the volume below it.
// ---------------------------------------------------------------------------
export const WORLD = {
  size: 260,        // seabed extent
  waterY: 32,       // the underside of the ocean surface
  floorY: 0,
  fogDensity: 0.0085,
};

// Uniform objects shared by every caustic-lit material (updated from main.js)
export const underwaterUniforms = {
  uTime: { value: 0 },
  uCausticStrength: { value: 1.0 },
};

const rand = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

// ---------------------------------------------------------------------------
// Canvas texture helpers
// ---------------------------------------------------------------------------
function makeCanvasTexture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

/**
 * Inject animated caustics + silt tinting into any MeshStandardMaterial.
 * Instancing-safe (uses instanceMatrix when present).
 */
function underwater(mat, { scale = 0.045 } = {}) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = underwaterUniforms.uTime;
    sh.uniforms.uCausticStrength = underwaterUniforms.uCausticStrength;
    sh.uniforms.uCausticScale = { value: scale };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + CAUSTIC_INJECT_VERT_COMMON)
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\n' + CAUSTIC_INJECT_VERT_BODY);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + CAUSTIC_INJECT_FRAG_COMMON)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + CAUSTIC_INJECT_FRAG_BODY);
  };
  mat.userData.underwater = true;
  return mat;
}

// A kelp frond: long, wavy, with a visible midrib and broken edges.
function frondTexture(width = 128, height = 512, hue = 0.22) {
  return makeCanvasTexture(width, height, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const cx = w / 2;
    const grad = ctx.createLinearGradient(0, h, 0, 0);
    grad.addColorStop(0, `hsl(${hue * 360}, 42%, 16%)`);
    grad.addColorStop(0.45, `hsl(${hue * 360}, 58%, 30%)`);
    grad.addColorStop(1, `hsl(${(hue + 0.04) * 360}, 72%, 52%)`);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(cx - w * 0.06, h);
    for (let i = 0; i <= 40; i++) {
      const t = i / 40;
      const y = h - t * h;
      const wob = Math.sin(t * 9.0) * w * 0.045;
      const halfW = w * (0.05 + 0.46 * Math.pow(Math.sin(Math.min(1, t * 1.04) * Math.PI), 0.70));
      ctx.lineTo(cx + halfW + wob, y);
    }
    for (let i = 40; i >= 0; i--) {
      const t = i / 40;
      const y = h - t * h;
      const wob = Math.sin(t * 9.0) * w * 0.045;
      const halfW = w * (0.045 + 0.44 * Math.pow(Math.sin(Math.min(1, t * 1.04) * Math.PI), 0.70));
      ctx.lineTo(cx - halfW - wob, y);
    }
    ctx.closePath();
    ctx.fill();

    // translucent inner glow along the midrib
    ctx.strokeStyle = `hsla(${(hue + 0.06) * 360}, 80%, 62%, 0.55)`;
    ctx.lineWidth = Math.max(1.5, w * 0.028);
    ctx.beginPath();
    for (let i = 0; i <= 40; i++) {
      const t = i / 40;
      const y = h - t * h;
      const x = cx + Math.sin(t * 9.0) * w * 0.045;
      i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    }
    ctx.stroke();

    // lateral veins
    ctx.strokeStyle = `hsla(${hue * 360}, 45%, 20%, 0.45)`;
    ctx.lineWidth = 1;
    for (let i = 3; i < 36; i++) {
      const t = i / 40, y = h - t * h;
      const halfW = w * (0.055 + 0.44 * Math.pow(Math.sin(Math.min(1, t * 1.04) * Math.PI), 0.70));
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(cx, y);
        ctx.quadraticCurveTo(cx + s * halfW * 0.5, y - h * 0.02, cx + s * halfW * 0.92, y - h * 0.035);
        ctx.stroke();
      }
    }
  });
}

// Fine sand with shell grit and pebbles.
function sandTexture() {
  const t = makeCanvasTexture(512, 512, (ctx, s) => {
    ctx.fillStyle = '#cbbd93';
    ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 14000; i++) {
      const g = 140 + Math.random() * 110;
      ctx.fillStyle = `rgba(${g},${g * 0.9},${g * 0.66},${rand(0.05, 0.25)})`;
      ctx.fillRect(Math.random() * s, Math.random() * s, rand(1, 3), rand(1, 3));
    }
    // ripple lines
    ctx.strokeStyle = 'rgba(255,250,230,0.12)';
    for (let i = 0; i < 60; i++) {
      ctx.lineWidth = rand(0.5, 2);
      ctx.beginPath();
      const y0 = Math.random() * s;
      for (let x = 0; x <= s; x += 16) {
        const y = y0 + Math.sin((x / s) * Math.PI * 6 + y0) * 9;
        x === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    // shell grit
    for (let i = 0; i < 700; i++) {
      ctx.fillStyle = `rgba(255,250,238,${rand(0.2, 0.6)})`;
      ctx.beginPath();
      ctx.arc(Math.random() * s, Math.random() * s, rand(0.6, 2.4), 0, 7);
      ctx.fill();
    }
    // dark organic patches
    for (let i = 0; i < 40; i++) {
      const x = Math.random() * s, y = Math.random() * s, r = rand(10, 40);
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(70,80,50,0.16)');
      g.addColorStop(1, 'rgba(70,80,50,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
    }
  });
  t.repeat.set(22, 22);
  return t;
}

// ---------------------------------------------------------------------------
// SEABED
// ---------------------------------------------------------------------------
export function buildFloor(scene) {
  const SEG = 220;
  const geo = new THREE.PlaneGeometry(WORLD.size, WORLD.size, SEG, SEG);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    let y = terrainHeight(x, z);
    // fine sand ripples for caustics to catch
    y += Math.sin(x * 1.9 + Math.sin(z * 0.7) * 2.0) * 0.055;
    y += Math.cos(z * 2.2 + x * 0.3) * 0.045;
    pos.setY(i, y);
  }
  geo.computeVertexNormals();

  const mat = underwater(new THREE.MeshStandardMaterial({
    map: sandTexture(),
    color: 0xb9a97e,
    roughness: 0.94,
    metalness: 0.0,
  }), { scale: 0.042 });

  const floor = new THREE.Mesh(geo, mat);
  floor.receiveShadow = true;
  floor.name = 'seabed';
  scene.add(floor);

  // Silt rim: a larger, darker plane under everything so there is no void
  const skirt = new THREE.Mesh(
    new THREE.RingGeometry(WORLD.size * 0.5, 420, 64, 1),
    new THREE.MeshBasicMaterial({ color: 0x0a2430, fog: true })
  );
  skirt.rotation.x = -Math.PI / 2;
  skirt.position.y = -6;
  skirt.name = 'silt-skirt';
  scene.add(skirt);

  return { floor, mat };
}

// ---------------------------------------------------------------------------
// WATER CEILING + sun window + ripple membrane
// ---------------------------------------------------------------------------
export function buildWaterCeiling(scene) {
  const geo = new THREE.PlaneGeometry(360, 360, 120, 120);
  const mat = new THREE.ShaderMaterial({
    vertexShader: WATER_CEILING_VERT,
    fragmentShader: WATER_CEILING_FRAG,
    uniforms: {
      uTime: { value: 0 },
      uSunDir: { value: new THREE.Vector3(0.35, 1.0, 0.25).normalize() },
      uCausticStrength: { value: 1.0 },
    },
    transparent: false,
    side: THREE.DoubleSide,
    depthWrite: true,
    fog: false,
  });
  mat.uniforms.uTime = underwaterUniforms.uTime;
  const ceil = new THREE.Mesh(geo, mat);
  ceil.rotation.x = Math.PI / 2;
  ceil.position.y = WORLD.waterY;
  ceil.name = 'water-ceiling';
  scene.add(ceil);

  // Soft glowing sun window where the shafts converge
  const glowGeo = new THREE.PlaneGeometry(90, 90);
  const glowMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: underwaterUniforms.uTime },
    vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: `
      uniform float uTime; varying vec2 vUv;
      void main(){
        float d = length(vUv - 0.5) * 2.0;
        float core = pow(max(0.0, 1.0 - d), 3.0);
        float flutter = 0.85 + 0.15 * sin(uTime * 0.8 + vUv.x * 12.0 + vUv.y * 9.0);
        float a = core * flutter * 0.55;
        gl_FragColor = vec4(vec3(0.85, 0.98, 1.0) * a, a);
      }`,
  });
  const glow = new THREE.Mesh(glowGeo, glowMat);
  glow.rotation.x = Math.PI / 2;
  glow.position.set(34, WORLD.waterY - 0.9, -22);
  glow.name = 'surface-glow';
  scene.add(glow);

  // Surface-tension membrane just below the waves, with drifting ring ripples
  const ripMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { uTime: underwaterUniforms.uTime },
    vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: `
      uniform float uTime; varying vec2 vUv;
      float h21(vec2 p){ p=fract(p*vec2(234.34,435.345)); p+=dot(p,p+34.23); return fract(p.x*p.y); }
      void main(){
        vec2 c = vUv - 0.5;
        float d = length(c) * 2.0;
        float rings = sin(d * 44.0 - uTime * 1.8) * 0.5 + 0.5;
        float cell = h21(floor(vUv * 90.0) + floor(uTime * 0.35));
        float sparkle = step(0.985, cell) * (0.4 + 0.6 * sin(uTime * 2.0 + cell * 30.0));
        float a = (1.0 - smoothstep(0.35, 1.0, d)) * rings * 0.13 + sparkle * 0.35 * (1.0 - smoothstep(0.3, 0.9, d));
        gl_FragColor = vec4(vec3(0.82, 0.97, 1.0), a);
      }`,
  });
  const rip = new THREE.Mesh(new THREE.PlaneGeometry(340, 340), ripMat);
  rip.rotation.x = Math.PI / 2;
  rip.position.y = WORLD.waterY - 0.75;
  rip.name = 'surface-ripples';
  scene.add(rip);

  return { ceil, mat, rip, ripMat, glow };
}

// ---------------------------------------------------------------------------
// GOD RAYS
// ---------------------------------------------------------------------------
export function buildGodRays(scene) {
  const group = new THREE.Group();
  group.name = 'god-rays';
  const rays = [];
  const spots = [
    { x: -34, z: -24, r: 9.0, tilt: 0.20 },
    { x: 20, z: 14, r: 11.0, tilt: -0.16 },
    { x: 52, z: -40, r: 7.0, tilt: 0.14 },
    { x: -10, z: 46, r: 9.5, tilt: 0.26 },
    { x: 70, z: 34, r: 5.5, tilt: -0.10 },
    { x: -62, z: 10, r: 6.5, tilt: 0.18 },
    { x: 6, z: -60, r: 8.0, tilt: -0.22 },
    { x: -46, z: 62, r: 5.0, tilt: 0.30 },
    { x: 88, z: -6, r: 4.5, tilt: 0.12 },
    { x: -88, z: -52, r: 6.0, tilt: -0.18 },
    { x: 34, z: 82, r: 7.5, tilt: 0.16 },
  ];
  spots.forEach((s, i) => {
    const h = WORLD.waterY + 2;
    const geo = new THREE.CylinderGeometry(s.r * 0.42, s.r, h, 28, 1, true);
    const mat = new THREE.ShaderMaterial({
      vertexShader: GODRAY_VERT,
      fragmentShader: GODRAY_FRAG,
      uniforms: {
        uTime: underwaterUniforms.uTime,
        uIntensity: { value: 0.30 },
        uSeed: { value: i * 1.73 },
        uHeight: { value: h },
      },
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending, fog: false,
    });
    const m = new THREE.Mesh(geo, mat);
    m.position.set(s.x, WORLD.waterY - h / 2 + 1, s.z);
    m.rotation.z = s.tilt;
    m.rotation.x = s.tilt * 0.55;
    m.renderOrder = 6;
    group.add(m);
    rays.push(mat);
  });
  scene.add(group);
  return { group, rays };
}

// ---------------------------------------------------------------------------
// ROCKS
// ---------------------------------------------------------------------------
function rockGeometry(seedScale = 1) {
  const geo = new THREE.IcosahedronGeometry(1, 3);
  const p = geo.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = 1
      + Math.sin(v.x * 3.1) * Math.cos(v.y * 2.7) * Math.sin(v.z * 3.3) * 0.30
      + Math.sin(v.x * 8.3 + 1.3) * Math.sin(v.z * 7.1) * 0.08;
    v.multiplyScalar(n * seedScale);
    v.y *= 0.78;
    p.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

export function buildRocks(scene) {
  const geo = rockGeometry();
  const mat = underwater(new THREE.MeshStandardMaterial({
    color: 0xffffff, roughness: 0.92, metalness: 0.02, flatShading: false,
  }), { scale: 0.05 });

  const count = 230;
  const inst = new THREE.InstancedMesh(geo, mat, count);
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  for (let i = 0; i < count; i++) {
    let x, z;
    if (i % 3 === 0) {
      // boulders stacked along the canyon walls
      const t = rand(-80, 80);
      x = t * 0.6 + 6 + rand(-11, 11);
      z = t * 0.8 + rand(-11, 11);
    } else {
      const a = rand(0, Math.PI * 2), r = Math.sqrt(Math.random()) * 105;
      x = Math.cos(a) * r; z = Math.sin(a) * r;
    }
    const s = rand(0.7, 4.6) * (i % 13 === 0 ? 2.0 : 1);
    dummy.position.set(x, terrainHeight(x, z) + s * 0.20, z);
    dummy.rotation.set(rand(0, 3), rand(0, 6.28), rand(0, 3));
    dummy.scale.set(s * rand(0.85, 1.5), s * rand(0.55, 1.0), s * rand(0.85, 1.5));
    dummy.updateMatrix();
    inst.setMatrixAt(i, dummy.matrix);
    col.setHSL(0.55 + rand(-0.06, 0.06), rand(0.05, 0.16), rand(0.16, 0.34));
    if (Math.random() < 0.4) col.lerp(new THREE.Color(0x3f6b4d), 0.45);
    inst.setColorAt(i, col);
  }
  inst.castShadow = inst.receiveShadow = true;
  inst.name = 'rocks';
  scene.add(inst);
  return inst;
}

// Distant canyon spires — big silhouettes framing the level like the chasm art.
export function buildSpires(scene) {
  const geo = rockGeometry();
  const mat = underwater(new THREE.MeshStandardMaterial({
    color: 0xffffff, roughness: 0.96, metalness: 0.0, flatShading: false,
  }), { scale: 0.04 });
  const group = new THREE.Group();
  group.name = 'canyon-spires';
  const COUNT = 34;
  const inst = new THREE.InstancedMesh(geo, mat, COUNT);
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  for (let i = 0; i < COUNT; i++) {
    const a = (i / COUNT) * Math.PI * 2 + rand(-0.06, 0.06);
    const r = rand(104, 126);
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    const hgt = rand(18, 52);
    dummy.position.set(x, terrainHeight(x, z) + hgt * 0.22 - 2.0, z);
    dummy.rotation.set(rand(-0.06, 0.06), rand(0, 6.28), rand(-0.06, 0.06));
    dummy.scale.set(rand(5, 13), hgt * rand(0.45, 0.85), rand(5, 13));
    dummy.updateMatrix();
    inst.setMatrixAt(i, dummy.matrix);
    col.setHSL(0.55, rand(0.06, 0.14), rand(0.10, 0.20));
    inst.setColorAt(i, col);
  }
  inst.castShadow = false;
  inst.receiveShadow = true;
  group.add(inst);
  scene.add(group);
  return group;
}

// ---------------------------------------------------------------------------
// KELP FOREST — long fronds anchored in the sand, reaching for the ceiling
// ---------------------------------------------------------------------------
export function buildKelp(scene) {
  const frond = frondTexture(128, 512, 0.20);
  const geo = new THREE.PlaneGeometry(1, 1, 2, 12);
  geo.translate(0, 0.5, 0);

  const mat = new THREE.MeshStandardMaterial({
    map: frond,
    color: 0xffffff,
    roughness: 0.62,
    metalness: 0.0,
    side: THREE.DoubleSide,
    transparent: false,
    alphaTest: 0.40,
    emissive: 0x0d2a12,
    emissiveIntensity: 0.45,
  });

  // Per-instance sway + a little twist along the frond
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = underwaterUniforms.uTime;
    sh.vertexShader = 'varying float vKy;\n' + sh.vertexShader;
    sh.fragmentShader = 'varying float vKy;\n' + sh.fragmentShader;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vKy = position.y;
        float phase = instanceMatrix[3][0] * 0.63 + instanceMatrix[3][2] * 1.27;
        float bend = pow(clamp(position.y, 0.0, 1.0), 1.7);
        float cur = sin(uTime * 0.7 + phase + position.y * 1.6);
        transformed.x += cur * 0.55 * bend;
        transformed.z += cos(uTime * 0.55 + phase * 1.21 + position.y * 1.2) * 0.42 * bend;
        transformed.x += sin(uTime * 1.9 + phase + position.y * 5.0) * 0.045 * bend;
      `);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 kDeep = vec3(0.16, 0.30, 0.08);
        vec3 kTip  = vec3(0.72, 0.80, 0.26);
        diffuseColor.rgb *= mix(kDeep, kTip, clamp(vKy, 0.0, 1.0)) * 2.1;
        diffuseColor.rgb += vec3(0.10, 0.16, 0.02) * smoothstep(0.85, 1.0, vKy);
      `);
  };
  mat.userData.underwater = false;

  const COUNT = 950;
  const inst = new THREE.InstancedMesh(geo, mat, COUNT);
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  const zones = [
    { x: -56, z: -40, r: 34 }, { x: -42, z: 32, r: 26 }, { x: 14, z: -56, r: 22 },
    { x: -76, z: 4, r: 20 }, { x: 34, z: 54, r: 20 }, { x: 66, z: 26, r: 16 },
  ];
  for (let i = 0; i < COUNT; i++) {
    const zn = pick(zones);
    const a = Math.random() * Math.PI * 2, rr = Math.sqrt(Math.random()) * zn.r;
    const x = zn.x + Math.cos(a) * rr, z = zn.z + Math.sin(a) * rr;
    const h = rand(9, 22);
    const w = rand(0.9, 2.6) * (h / 16);
    dummy.position.set(x, terrainHeight(x, z) - 0.3, z);
    dummy.rotation.set(rand(-0.10, 0.10), rand(0, 6.28), rand(-0.10, 0.10));
    dummy.scale.set(w, h, 1);
    dummy.updateMatrix();
    inst.setMatrixAt(i, dummy.matrix);
    const hue = 0.17 + rand(-0.03, 0.05);
    col.setHSL(hue, rand(0.45, 0.75), rand(0.36, 0.60));
    inst.setColorAt(i, col);
  }
  inst.castShadow = true;
  inst.receiveShadow = true;
  inst.name = 'kelp';
  scene.add(inst);
  return { inst, mat };
}

// ---------------------------------------------------------------------------
// SEAGRASS MEADOWS — dense low blades carpeting the reef flats
// ---------------------------------------------------------------------------
export function buildSeagrass(scene) {
  const tex = frondTexture(64, 256, 0.30);
  const geo = new THREE.PlaneGeometry(1, 1, 1, 4);
  geo.translate(0, 0.5, 0);
  const mat = new THREE.MeshStandardMaterial({
    map: tex, color: 0xffffff, roughness: 0.75, side: THREE.DoubleSide,
    transparent: false, alphaTest: 0.35, emissive: 0x0d2a10, emissiveIntensity: 0.35,
  });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = underwaterUniforms.uTime;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float ph = instanceMatrix[3][0] * 1.11 + instanceMatrix[3][2] * 0.77;
        float b = pow(clamp(position.y, 0.0, 1.0), 1.5);
        transformed.x += sin(uTime * 1.6 + ph + position.y * 3.0) * 0.22 * b;
        transformed.z += cos(uTime * 1.25 + ph * 1.3 + position.y * 2.4) * 0.16 * b;
      `);
  };

  const COUNT = 2600;
  const inst = new THREE.InstancedMesh(geo, mat, COUNT);
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  const patches = [
    { x: 46, z: 16, r: 30 }, { x: -20, z: 60, r: 24 }, { x: 18, z: -30, r: 22 },
    { x: -52, z: -10, r: 20 }, { x: 0, z: 0, r: 18 },
  ];
  for (let i = 0; i < COUNT; i++) {
    const zn = pick(patches);
    const a = Math.random() * Math.PI * 2, rr = Math.pow(Math.random(), 0.6) * zn.r;
    const x = zn.x + Math.cos(a) * rr, z = zn.z + Math.sin(a) * rr;
    const h = rand(0.9, 3.4);
    dummy.position.set(x, terrainHeight(x, z) - 0.05, z);
    dummy.rotation.set(rand(-0.2, 0.2), rand(0, 6.28), rand(-0.2, 0.2));
    dummy.scale.set(rand(0.28, 0.75), h, 1);
    dummy.updateMatrix();
    inst.setMatrixAt(i, dummy.matrix);
    col.setHSL(0.26 + rand(-0.05, 0.04), rand(0.4, 0.8), rand(0.3, 0.55));
    inst.setColorAt(i, col);
  }
  inst.receiveShadow = true;
  inst.name = 'seagrass';
  scene.add(inst);
  return { inst, mat };
}

// ---------------------------------------------------------------------------
// CORALS / ANEMONES / SPONGES
// ---------------------------------------------------------------------------
function mergeGeos(geos) {
  const list = geos.map(g => (g.index ? g.toNonIndexed() : g));
  let total = 0;
  list.forEach(g => total += g.attributes.position.count);
  const pos = new Float32Array(total * 3);
  const nor = new Float32Array(total * 3);
  const uv = new Float32Array(total * 2);
  let off = 0;
  for (const g of list) {
    pos.set(g.attributes.position.array, off * 3);
    if (g.attributes.normal) nor.set(g.attributes.normal.array, off * 3);
    if (g.attributes.uv) uv.set(g.attributes.uv.array, off * 2);
    off += g.attributes.position.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return out;
}

function branchGeometry() {
  const parts = [];
  function branch(pos, dir, len, rad, depth) {
    const end = pos.clone().addScaledVector(dir, len);
    const geo = new THREE.CylinderGeometry(rad * 0.62, rad, len, 5, 1);
    geo.translate(0, len / 2, 0);
    geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize()));
    geo.translate(pos.x, pos.y, pos.z);
    parts.push(geo);
    if (depth <= 0) return;
    const n = depth > 2 ? 3 : 2;
    for (let i = 0; i < n; i++) {
      const nd = dir.clone();
      nd.x += rand(-0.6, 0.6); nd.z += rand(-0.6, 0.6); nd.y += rand(0.05, 0.55);
      nd.normalize();
      branch(end, nd, len * rand(0.55, 0.78), rad * 0.64, depth - 1);
    }
  }
  branch(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 1, 0), 1.1, 0.15, 3);
  return mergeGeos(parts);
}

export const coralZones = [
  { x: 50, z: 18, r: 26, palette: [0xff5a7a, 0xff8c42, 0xffd166] },   // reef garden
  { x: -16, z: 60, r: 21, palette: [0xff2e88, 0xb5179e, 0x7209b7] },  // neon grotto
  { x: 20, z: -32, r: 19, palette: [0xff6b6b, 0xfeca57, 0x48dbfb] },
  { x: -52, z: -14, r: 17, palette: [0xee5253, 0xff9ff3, 0xf368e0] },
  { x: 66, z: 56, r: 14, palette: [0x00d2d3, 0x54a0ff, 0xff9f43] },
];

export function buildCorals(scene) {
  const group = new THREE.Group();
  group.name = 'corals';
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();

  // --- branching staghorn
  const branchGeo = branchGeometry();
  const branchMat = underwater(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, emissive: 0x220a12, emissiveIntensity: 0.5 }), { scale: 0.07 });
  const bCount = 170;
  const bInst = new THREE.InstancedMesh(branchGeo, branchMat, bCount);
  for (let i = 0; i < bCount; i++) {
    const zn = pick(coralZones);
    const a = Math.random() * Math.PI * 2, rr = Math.sqrt(Math.random()) * zn.r;
    const x = zn.x + Math.cos(a) * rr, z = zn.z + Math.sin(a) * rr;
    const s = rand(0.6, 2.3);
    dummy.position.set(x, terrainHeight(x, z), z);
    dummy.rotation.set(0, rand(0, 6.28), 0);
    dummy.scale.setScalar(s);
    dummy.updateMatrix();
    bInst.setMatrixAt(i, dummy.matrix);
    col.set(pick(zn.palette)).offsetHSL(rand(-0.02, 0.02), 0, rand(-0.06, 0.06));
    bInst.setColorAt(i, col);
  }
  bInst.castShadow = true;
  group.add(bInst);

  // --- table corals
  const tableGeo = mergeGeos([
    (() => { const g = new THREE.CylinderGeometry(0.13, 0.19, 1, 6); g.translate(0, 0.5, 0); return g; })(),
    (() => { const g = new THREE.CylinderGeometry(1.5, 1.32, 0.12, 20); g.translate(0, 1.05, 0); return g; })(),
  ]);
  const tableMat = underwater(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.62, side: THREE.DoubleSide }), { scale: 0.06 });
  const tCount = 90;
  const tInst = new THREE.InstancedMesh(tableGeo, tableMat, tCount);
  for (let i = 0; i < tCount; i++) {
    const zn = pick(coralZones.slice(0, 3));
    const a = Math.random() * Math.PI * 2, rr = Math.sqrt(Math.random()) * zn.r;
    const x = zn.x + Math.cos(a) * rr, z = zn.z + Math.sin(a) * rr;
    dummy.position.set(x, terrainHeight(x, z), z);
    dummy.rotation.set(rand(-0.12, 0.12), rand(0, 6.28), rand(-0.12, 0.12));
    dummy.scale.setScalar(rand(0.7, 2.1));
    dummy.updateMatrix();
    tInst.setMatrixAt(i, dummy.matrix);
    col.setHSL(rand(0.08, 0.16), rand(0.25, 0.55), rand(0.55, 0.78));
    tInst.setColorAt(i, col);
  }
  tInst.castShadow = true;
  group.add(tInst);

  // --- brain corals
  const brainGeo = new THREE.SphereGeometry(1, 22, 14);
  {
    const p = brainGeo.attributes.position; const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const n = 1 + Math.sin(v.x * 9) * Math.sin(v.y * 8) * Math.sin(v.z * 9) * 0.08;
      v.multiplyScalar(n); v.y *= 0.6;
      p.setXYZ(i, v.x, v.y, v.z);
    }
    brainGeo.computeVertexNormals();
  }
  const brainMat = underwater(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 }), { scale: 0.08 });
  const brCount = 110;
  const brInst = new THREE.InstancedMesh(brainGeo, brainMat, brCount);
  for (let i = 0; i < brCount; i++) {
    const zn = pick(coralZones);
    const a = Math.random() * Math.PI * 2, rr = Math.sqrt(Math.random()) * zn.r * 1.1;
    const x = zn.x + Math.cos(a) * rr, z = zn.z + Math.sin(a) * rr;
    dummy.position.set(x, terrainHeight(x, z) + 0.22, z);
    dummy.rotation.set(0, rand(0, 6.28), 0);
    dummy.scale.setScalar(rand(0.45, 1.7));
    dummy.updateMatrix();
    brInst.setMatrixAt(i, dummy.matrix);
    col.setHSL(rand(0.06, 0.14), rand(0.3, 0.55), rand(0.4, 0.62));
    brInst.setColorAt(i, col);
  }
  brInst.castShadow = brInst.receiveShadow = true;
  group.add(brInst);

  // --- sea fans (alpha-textured lattice)
  const fanTex = makeCanvasTexture(256, 256, (ctx, s) => {
    ctx.clearRect(0, 0, s, s);
    ctx.strokeStyle = 'rgba(255,255,255,0.95)';
    for (let i = 0; i < 34; i++) {
      ctx.lineWidth = rand(1, 3.2);
      ctx.beginPath();
      ctx.moveTo(s / 2, s);
      ctx.quadraticCurveTo(s / 2 + rand(-80, 80), s * 0.55, s / 2 + rand(-118, 118), rand(6, s * 0.45));
      ctx.stroke();
    }
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(s / 2, s); ctx.lineTo(s / 2, s * 0.55); ctx.stroke();
  });
  const fanMat = underwater(new THREE.MeshStandardMaterial({
    map: fanTex, color: 0xffffff, transparent: true, side: THREE.DoubleSide,
    alphaTest: 0.10, roughness: 0.7, emissive: 0x1a0712, emissiveIntensity: 0.6,
  }), { scale: 0.07 });
  const fCount = 80;
  const fInst = new THREE.InstancedMesh(new THREE.PlaneGeometry(2.6, 2.6), fanMat, fCount);
  for (let i = 0; i < fCount; i++) {
    const zn = pick(coralZones);
    const a = Math.random() * Math.PI * 2, rr = Math.sqrt(Math.random()) * zn.r;
    const x = zn.x + Math.cos(a) * rr, z = zn.z + Math.sin(a) * rr;
    dummy.position.set(x, terrainHeight(x, z) + 1.2, z);
    dummy.rotation.set(0, rand(0, 6.28), rand(-0.08, 0.08));
    dummy.scale.setScalar(rand(0.6, 1.7));
    dummy.updateMatrix();
    fInst.setMatrixAt(i, dummy.matrix);
    col.setHSL(rand(0.84, 0.99), 0.8, rand(0.5, 0.7));
    fInst.setColorAt(i, col);
  }
  group.add(fInst);

  // --- tube sponges
  const tubeGeo = mergeGeos([
    (() => { const g = new THREE.CylinderGeometry(0.16, 0.2, 1, 8, 1, true); g.translate(0, 0.5, 0); return g; })(),
    (() => { const g = new THREE.TorusGeometry(0.17, 0.05, 5, 10); g.rotateX(Math.PI / 2); g.translate(0, 1.0, 0); return g; })(),
  ]);
  const tubeMat = underwater(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, side: THREE.DoubleSide }), { scale: 0.07 });
  const tuCount = 120;
  const tuInst = new THREE.InstancedMesh(tubeGeo, tubeMat, tuCount);
  for (let i = 0; i < tuCount; i++) {
    const zn = pick(coralZones);
    const a = Math.random() * Math.PI * 2, rr = Math.sqrt(Math.random()) * zn.r;
    const x = zn.x + Math.cos(a) * rr, z = zn.z + Math.sin(a) * rr;
    dummy.position.set(x, terrainHeight(x, z), z);
    dummy.rotation.set(rand(-0.1, 0.1), rand(0, 6.28), rand(-0.1, 0.1));
    dummy.scale.set(rand(0.5, 1.1), rand(0.8, 2.8), rand(0.5, 1.1));
    dummy.updateMatrix();
    tuInst.setMatrixAt(i, dummy.matrix);
    col.setHSL(rand(0.42, 0.62), rand(0.45, 0.8), rand(0.35, 0.6));
    tuInst.setColorAt(i, col);
  }
  group.add(tuInst);

  // --- anemones: waving tentacle cones with a glowing base
  const anemGeo = new THREE.ConeGeometry(0.085, 0.75, 5);
  anemGeo.translate(0, 0.375, 0);
  const anemMat = new THREE.MeshStandardMaterial({
    color: 0xffffff, roughness: 0.35, emissive: 0x1b3d00, emissiveIntensity: 0.9,
    transparent: true, opacity: 0.95,
  });
  anemMat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = underwaterUniforms.uTime;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float ph = instanceMatrix[3][0] * 0.91 + instanceMatrix[3][2] * 1.13;
        transformed.x += sin(uTime * 2.1 + ph + transformed.y * 5.0) * 0.14 * transformed.y;
        transformed.z += cos(uTime * 1.7 + ph * 1.4 + transformed.y * 4.2) * 0.11 * transformed.y;
      `);
  };
  const aCount = 320;
  const aInst = new THREE.InstancedMesh(anemGeo, anemMat, aCount);
  for (let i = 0; i < aCount; i++) {
    const zn = pick(coralZones);
    const a = Math.random() * Math.PI * 2, rr = Math.sqrt(Math.random()) * zn.r;
    const x = zn.x + Math.cos(a) * rr, z = zn.z + Math.sin(a) * rr;
    dummy.position.set(x, terrainHeight(x, z), z);
    dummy.rotation.set(rand(-0.2, 0.2), rand(0, 6.28), rand(-0.2, 0.2));
    dummy.scale.setScalar(rand(0.5, 1.5));
    dummy.updateMatrix();
    aInst.setMatrixAt(i, dummy.matrix);
    col.setHSL(rand(0.2, 0.95), 0.85, 0.55);
    aInst.setColorAt(i, col);
  }
  group.add(aInst);

  scene.add(group);
  return { group, anemMat, branchMat, tableMat, brainMat, fanMat, tubeMat };
}

// ---------------------------------------------------------------------------
// SEAFLOOR LIFE: starfish, urchins, shells, clams, rubble
// ---------------------------------------------------------------------------
export function buildSeafloorLife(scene) {
  const group = new THREE.Group();
  group.name = 'seafloor-life';
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();

  // starfish
  const starShape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? 0.55 : 0.2;
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    const x = Math.cos(a) * r, y = Math.sin(a) * r;
    i === 0 ? starShape.moveTo(x, y) : starShape.lineTo(x, y);
  }
  const starGeo = new THREE.ExtrudeGeometry(starShape, { depth: 0.1, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, curveSegments: 2 });
  starGeo.rotateX(-Math.PI / 2);
  const sCount = 110;
  const sInst = new THREE.InstancedMesh(starGeo, underwater(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.72 }), { scale: 0.09 }), sCount);
  for (let i = 0; i < sCount; i++) {
    const a = rand(0, 6.28), r = Math.sqrt(Math.random()) * 95;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    dummy.position.set(x, terrainHeight(x, z) + 0.06, z);
    dummy.rotation.set(0, rand(0, 6.28), 0);
    dummy.scale.setScalar(rand(0.5, 1.4));
    dummy.updateMatrix();
    sInst.setMatrixAt(i, dummy.matrix);
    col.setHSL(rand(0.01, 0.13), 0.85, rand(0.42, 0.62));
    sInst.setColorAt(i, col);
  }
  sInst.receiveShadow = true;
  group.add(sInst);

  // urchins
  const urchGeo = new THREE.IcosahedronGeometry(0.34, 1);
  const uCount = 140;
  const uInst = new THREE.InstancedMesh(urchGeo, underwater(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 }), { scale: 0.09 }), uCount);
  for (let i = 0; i < uCount; i++) {
    const a = rand(0, 6.28), r = Math.sqrt(Math.random()) * 95;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    dummy.position.set(x, terrainHeight(x, z) + 0.2, z);
    dummy.rotation.set(rand(0, 3), rand(0, 3), 0);
    dummy.scale.setScalar(rand(0.6, 1.5));
    dummy.updateMatrix();
    uInst.setMatrixAt(i, dummy.matrix);
    col.setHSL(rand(0.6, 0.88), 0.45, rand(0.10, 0.24));
    uInst.setColorAt(i, col);
  }
  group.add(uInst);

  // shells
  const shCount = 150;
  const shInst = new THREE.InstancedMesh(new THREE.ConeGeometry(0.22, 0.32, 8), underwater(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.38, metalness: 0.05 }), { scale: 0.1 }), shCount);
  for (let i = 0; i < shCount; i++) {
    const a = rand(0, 6.28), r = Math.sqrt(Math.random()) * 95;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    dummy.position.set(x, terrainHeight(x, z) + 0.1, z);
    dummy.rotation.set(rand(-0.5, 0.5), rand(0, 6.28), rand(-0.5, 0.5));
    dummy.scale.setScalar(rand(0.5, 1.2));
    dummy.updateMatrix();
    shInst.setMatrixAt(i, dummy.matrix);
    col.setHSL(rand(0.05, 0.13), rand(0.3, 0.6), rand(0.7, 0.92));
    shInst.setColorAt(i, col);
  }
  group.add(shInst);

  // coral rubble
  const rCount = 260;
  const rInst = new THREE.InstancedMesh(rockGeometry(0.35), underwater(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95 }), { scale: 0.09 }), rCount);
  for (let i = 0; i < rCount; i++) {
    const a = rand(0, 6.28), r = Math.sqrt(Math.random()) * 100;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    dummy.position.set(x, terrainHeight(x, z) + 0.05, z);
    dummy.rotation.set(rand(0, 3), rand(0, 3), rand(0, 3));
    dummy.scale.setScalar(rand(0.3, 1.1));
    dummy.updateMatrix();
    rInst.setMatrixAt(i, dummy.matrix);
    col.setHSL(rand(0.05, 0.55), rand(0.1, 0.4), rand(0.3, 0.55));
    rInst.setColorAt(i, col);
  }
  group.add(rInst);

  scene.add(group);
  return group;
}

// ---------------------------------------------------------------------------
// BUBBLES — rising toward the water above, popping at the membrane
// ---------------------------------------------------------------------------
export function buildBubbles(scene, count = 900) {
  const geo = new THREE.BufferGeometry();
  const positions = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const seeds = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    positions[i * 3] = rand(-90, 90);
    positions[i * 3 + 1] = rand(0, WORLD.waterY);
    positions[i * 3 + 2] = rand(-90, 90);
    sizes[i] = rand(0.5, 3.0);
    seeds[i] = Math.random() * 100;
  }
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));

  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.NormalBlending,
    uniforms: { uTime: underwaterUniforms.uTime },
    vertexShader: `
      attribute float aSize; attribute float aSeed;
      uniform float uTime;
      varying float vA;
      void main(){
        vec3 p = position;
        float speed = 1.1 + fract(aSeed) * 1.8;
        p.y = mod(p.y + uTime * speed, ${WORLD.waterY.toFixed(1)});
        p.x += sin(uTime * 1.4 + aSeed) * 0.6;
        p.z += cos(uTime * 1.1 + aSeed * 1.3) * 0.6;
        vA = smoothstep(0.0, 1.5, p.y) * (1.0 - smoothstep(${(WORLD.waterY - 6).toFixed(1)}, ${WORLD.waterY.toFixed(1)}, p.y));
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = aSize * 55.0 / max(0.001, -mv.z);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      varying float vA;
      void main(){
        vec2 c = gl_PointCoord - 0.5;
        float d = length(c);
        float rim = (1.0 - smoothstep(0.34, 0.5, d)) * smoothstep(0.16, 0.40, d);
        float hl = 1.0 - smoothstep(0.0, 0.16, length(c - vec2(-0.14, -0.14)));
        float body = (1.0 - smoothstep(0.30, 0.48, d)) * 0.14;
        float a = (rim * 0.85 + hl * 0.9 + body) * vA;
        if (a < 0.004) discard;
        gl_FragColor = vec4(vec3(0.88, 0.98, 1.0), a);
      }`,
  });
  const pts = new THREE.Points(geo, mat);
  pts.name = 'bubbles';
  pts.renderOrder = 8;
  scene.add(pts);
  return { pts, mat };
}

// ---------------------------------------------------------------------------
// MARINE SNOW / PLANKTON
// ---------------------------------------------------------------------------
export function buildPlankton(scene, count = 3200) {
  const geo = new THREE.BufferGeometry();
  const positions = new Float32Array(count * 3);
  const seeds = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    positions[i * 3] = rand(-105, 105);
    positions[i * 3 + 1] = rand(0, WORLD.waterY - 1);
    positions[i * 3 + 2] = rand(-105, 105);
    seeds[i] = Math.random() * 100;
  }
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: underwaterUniforms.uTime },
    vertexShader: `
      attribute float aSeed; uniform float uTime; varying float vTw;
      void main(){
        vec3 p = position;
        p.x += sin(uTime * 0.11 + aSeed) * 2.4;
        p.y += sin(uTime * 0.08 + aSeed * 1.7) * 1.5 - mod(uTime * 0.18 + aSeed, 6.0);
        p.z += cos(uTime * 0.09 + aSeed) * 2.4;
        vTw = 0.45 + 0.55 * sin(uTime * 1.6 + aSeed * 7.0);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = (0.6 + fract(aSeed) * 1.6) * 90.0 / max(0.001, -mv.z);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      varying float vTw;
      void main(){
        float d = length(gl_PointCoord - 0.5);
        float a = (1.0 - smoothstep(0.05, 0.5, d)) * (0.14 + vTw * 0.38);
        if (a < 0.004) discard;
        gl_FragColor = vec4(vec3(0.78, 0.96, 1.0), a);
      }`,
  });
  const pts = new THREE.Points(geo, mat);
  pts.name = 'plankton';
  pts.renderOrder = 7;
  scene.add(pts);
  return { pts, mat };
}

// ---------------------------------------------------------------------------
// BACKDROP DOME — a gradient that sells "bright water above, dark air below"
// ---------------------------------------------------------------------------
export function buildBackdrop(scene) {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { uTime: underwaterUniforms.uTime },
    vertexShader: `varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      uniform float uTime; varying vec3 vP;
      float h21(vec2 p){ p = fract(p * vec2(234.34, 435.345)); p += dot(p, p + 34.23); return fract(p.x * p.y); }
      void main(){
        vec3 d = normalize(vP);
        float h = d.y;
        vec3 top = vec3(0.32, 0.74, 0.84);
        vec3 midHi = vec3(0.06, 0.42, 0.52);
        vec3 mid = vec3(0.02, 0.20, 0.29);
        vec3 bot = vec3(0.008, 0.07, 0.11);
        vec3 col = h > 0.0 ? mix(midHi, top, pow(h, 1.3)) : mix(mid, bot, pow(-h, 0.85));
        // faint horizontal banding / thermocline haze
        col += vec3(0.02, 0.08, 0.09) * sin(h * 26.0 + uTime * 0.05) * 0.4;
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(430, 32, 20), mat);
  dome.name = 'backdrop';
  dome.renderOrder = -1;
  scene.add(dome);
  return dome;
}
