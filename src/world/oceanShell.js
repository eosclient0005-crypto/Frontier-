/* =============================================================================
   THE WATER IS ABOVE.
   A dry basin under an intact sea. This module builds:

     · seaCeiling   — the underside of the water as a real disc at y = seaLevel,
                      with caustics, swell and a bright meniscus edge. Because it
                      is geometry (not a skybox) the plane meets the far haze at a
                      true horizon line, which is the whole visual premise:
                      water above, air below.
     · backdrop     — the dome behind everything: distant water haze, the violet
                      depth band, the light of the surface bleeding down
     · godRays      — shafts dropping out of the ceiling into the basin
     · bubbleColumns— vents streaming bubbles up toward the surface
   ========================================================================== */

import * as THREE from 'three';
import { NOISE, CAUSTICS } from '../core/glsl.js';
import { PAL, LEVEL } from '../core/palette.js';
import { SHAFTS, VENTS } from './levelData.js';
import { heightAt } from './terrain.js';
import { makeRng } from '../core/rng.js';

/* ------------------------------------------------------------- sea ceiling */

const CEIL_VERT = /* glsl */ `
uniform float uTime;
varying vec3 vWorld;
varying vec2 vUv;
varying float vR;

void main(){
  vec4 wp = modelMatrix * vec4(position, 1.0);
  // the sheet of water breathes: long swells rolling beneath the surface
  float r = length(wp.xz);
  float swell = sin(wp.x * 0.021 + uTime * 0.13) * 1.5
              + sin(wp.z * 0.017 - uTime * 0.11) * 1.3
              + sin((wp.x + wp.z) * 0.043 + uTime * 0.21) * 0.7;
  swell *= smoothstep(0.0, 60.0, r) * (1.0 - smoothstep(240.0, 330.0, r));
  wp.y += swell;
  vWorld = wp.xyz;
  vUv = uv;
  vR = r;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const CEIL_FRAG = /* glsl */ `
${NOISE}
${CAUSTICS}
uniform float uTime;
uniform vec3 uWaterLight;
uniform vec3 uWaterMid;
uniform vec3 uHaze;
uniform vec3 uSunDir;
uniform vec3 uCamPos;
uniform float uRadius;
uniform vec2 uSunXZ;

varying vec3 vWorld;
varying vec2 vUv;
varying float vR;

void main(){
  vec2 p = vWorld.xz;

  // ---- travelling swells: the shape of the water, seen from below --------
  // three crossed wave trains, slowly drifting, bending the light net
  float w1 = sin(p.x * 0.055 + p.y * 0.021 + uTime * 0.42);
  float w2 = sin(p.y * 0.061 - p.x * 0.017 - uTime * 0.33);
  float w3 = sin((p.x - p.y) * 0.037 + uTime * 0.24);
  float wave = (w1 * 0.45 + w2 * 0.35 + w3 * 0.32);
  vec2 warp = vec2(w1 + w3, w2 - w3) * 2.6;

  // ---- the caustic net, at the scale you would actually see it ----------
  // cells of a few metres, sharpened into thin bright lines on the troughs
  float ca  = caustics((p + warp) * 1.35, uTime * 1.05);
  float ca2 = caustics((p - warp * 1.4) * 3.10 + 37.0, uTime * 1.55 + 3.1);
  float ca3 = caustics((p + warp * 0.4) * 0.42 - 11.0, uTime * 0.55 + 6.7);

  // ---- base water body -------------------------------------------------
  float depthTint = fbm2(p * 0.006 + vec2(uTime * 0.004), 3);
  // the water body reads deep teal; the light net sits on top of it
  vec3 water = mix(uWaterMid * 0.42, uWaterMid * 0.86, depthTint);
  water = mix(water, uWaterLight * 0.52, 0.26 + wave * 0.20);

  // the net itself: additive, feathered, never fully blown out
  water += vec3(0.58, 0.96, 1.0) * pow(ca, 2.4) * 1.55;
  water += vec3(0.78, 1.0, 1.0) * pow(ca2, 3.0) * 0.70;
  water += vec3(0.38, 0.88, 1.0) * pow(ca3, 1.9) * 0.62;

  // crest/trough shading of the swells
  water *= 0.90 + 0.20 * (wave * 0.5 + 0.5);

  // ---- grazing: the far surface compresses into a bright haze ----------
  float grazing = smoothstep(0.10, 0.92, clamp(1.0 - (uCamPos.y < vWorld.y ? 1.0 : 0.0), 0.0, 1.0));
  vec3 V = normalize(uCamPos - vWorld);
  float ang = pow(1.0 - clamp(V.y, 0.0, 1.0), 2.6);
  water = mix(water, mix(uWaterLight, uHaze, 0.30), ang * 0.72);

  // ---- the sun: a soft wound in the surface with a broad bloom ---------
  vec3 toSun = normalize(uSunDir);
  vec3 toSurface = normalize(vWorld - uCamPos);
  float sunDot = max(dot(toSurface, toSun), 0.0);
  water += vec3(0.92, 1.0, 1.0) * pow(sunDot, 60.0) * 3.2;
  water += vec3(0.55, 0.96, 1.0) * pow(sunDot, 12.0) * 0.55;
  water += vec3(0.30, 0.72, 0.86) * pow(sunDot, 3.0) * 0.18;
  float sunPatch = exp(-pow(length(p - uSunXZ) / 105.0, 2.0));
  water += vec3(0.30, 0.80, 0.92) * sunPatch * 0.22;

  // ---- rim: the water sheet thins into haze at the horizon -------------
  float rimFade = smoothstep(uRadius * 0.62, uRadius * 0.99, vR);
  water = mix(water, mix(uHaze, uWaterLight, 0.42), rimFade * 0.9);

  // fine dither against banding
  water += (vnoise2(p * 2.3 + uTime * 0.3) - 0.5) * 0.010;

  gl_FragColor = vec4(water, 1.0);
}
`;

/* ------------------------------------------------------------------ backdrop */

const DOME_VERT = /* glsl */ `
varying vec3 vDir;
void main(){
  vDir = normalize(position);
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
}
`;

const DOME_FRAG = /* glsl */ `
${NOISE}
uniform vec3 uDeep;
uniform vec3 uHaze;
uniform vec3 uLight;
uniform vec3 uAbyss;
uniform float uTime;
varying vec3 vDir;

void main(){
  vec3 d = normalize(vDir);
  float up = d.y;

  // below the water line: cold, deep, violet at the horizon, black in the pit
  vec3 low = mix(uAbyss, uHaze, smoothstep(-0.55, 0.12, up));
  low = mix(low, uDeep, smoothstep(-0.9, -0.3, up) * 0.55);

  // above it: the body of the ocean, darkening with the angle
  vec3 high = mix(uHaze, uLight, smoothstep(0.0, 0.55, up));
  high = mix(high, uLight * 1.35, smoothstep(0.75, 1.0, up));

  vec3 col = mix(low, high, smoothstep(-0.03, 0.14, up));

  // a faint, vast shimmer in the water overhead
  col += uLight * 0.05 * smoothstep(0.2, 1.0, up)
       * (0.5 + 0.5 * sin(d.x * 40.0 + uTime * 0.2) * sin(d.z * 37.0 - uTime * 0.15));

  // horizon band: where the water column compresses into haze
  col = mix(col, uHaze, exp(-pow((up - 0.02) * 12.0, 2.0)) * 0.35);

  // dither
  col += (hash12(gl_FragCoord.xy + uTime) - 0.5) * 0.008;
  gl_FragColor = vec4(col, 1.0);
}
`;

/* ------------------------------------------------------------------ god rays */

const RAY_VERT = /* glsl */ `
uniform float uTime;
uniform float uShaftSeed;
varying vec2 vUv;
varying vec3 vWorld;

void main(){
  vec3 p = position;
  float h = clamp(uv.y, 0.0, 1.0);       // 1 at the sea, 0 at the floor
  float breathe = sin(uTime * 0.33 + uShaftSeed * 6.28) * 0.05
                + sin(uTime * 0.19 - uShaftSeed * 3.1) * 0.035;
  p.xz *= 1.0 + (1.0 - h) * 0.9 + breathe;
  p.x += sin(uTime * 0.21 + h * 1.8 + uShaftSeed * 9.0) * (1.0 - h) * 4.0;
  p.z += cos(uTime * 0.17 + h * 1.4 + uShaftSeed * 5.0) * (1.0 - h) * 3.0;
  vUv = uv;
  vec4 wp = modelMatrix * vec4(p, 1.0);
  vWorld = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const RAY_FRAG = /* glsl */ `
${NOISE}
uniform float uTime;
uniform vec3 uRayColor;
uniform vec3 uCamPos;
uniform float uPower;
uniform float uShaftSeed;

varying vec2 vUv;
varying vec3 vWorld;

void main(){
  float h = clamp(vUv.y, 0.0, 1.0);
  vec2 c = vUv - 0.5;

  float across = 1.0 - smoothstep(0.08, 0.5, abs(c.x) * 1.65);
  across *= 1.0 - smoothstep(0.30, 0.5, abs(c.y));
  across = pow(across, 1.35);

  float vert = pow(h, 1.30);
  vert *= smoothstep(0.0, 0.26, h);
  vert *= smoothstep(1.02, 0.88, h);

  float stri = vnoise2(vec2(c.x * 6.0 + uShaftSeed * 13.0, vUv.y * 2.6 + uTime * 0.22));
  stri = 0.48 + 0.92 * stri;
  float stri2 = vnoise2(vec2(c.x * 19.0 - uTime * 0.12, vUv.y * 7.0 + uTime * 0.36));
  stri *= 0.66 + 0.58 * stri2;

  float motes = pow(vnoise2(vec2(c.x * 34.0, vUv.y * 19.0 - uTime * 0.55)), 6.0) * 4.5;

  float camDist = distance(uCamPos, vWorld);
  float camFade = smoothstep(2.0, 24.0, camDist);
  float a = (across * vert * stri + motes * vert * 0.30) * uPower * camFade;
  a *= exp(-pow(camDist * 0.0034, 2.0));

  vec3 col = uRayColor * (0.85 + 0.95 * h);
  gl_FragColor = vec4(col * a, a * 0.95);
  if (a < 0.0015) discard;
}
`;

/* --------------------------------------------------------------------- */

export class OceanShell {
  constructor(scene) {
    this.group = new THREE.Group();
    this.group.name = 'ocean-shell';
    scene.add(this.group);
    this.time = 0;
    this.seaY = LEVEL.seaLevel;

    // ---------------- the water ceiling (a real disc) ---------------------
    const R = 330;
    const ceilGeo = new THREE.CircleGeometry(R, 128, 0, Math.PI * 2);
    ceilGeo.rotateX(Math.PI / 2); // facing down
    this.ceilMat = new THREE.ShaderMaterial({
      vertexShader: CEIL_VERT,
      fragmentShader: CEIL_FRAG,
      uniforms: {
        uTime: { value: 0 },
        uWaterLight: { value: new THREE.Color(PAL.waterLight) },
        uWaterMid: { value: new THREE.Color(PAL.waterMid) },
        uHaze: { value: new THREE.Color(PAL.distanceHaze) },
        uSunDir: { value: new THREE.Vector3(-0.18, 1.0, 0.14).normalize() },
        uCamPos: { value: new THREE.Vector3() },
        uRadius: { value: R },
        uSunXZ: { value: new THREE.Vector2(-16, 12) },
      },
      side: THREE.DoubleSide,
      depthWrite: true,
      fog: false,
    });
    const ceiling = new THREE.Mesh(ceilGeo, this.ceilMat);
    ceiling.name = 'sea-ceiling';
    ceiling.position.y = this.seaY;
    ceiling.renderOrder = -80;
    ceiling.frustumCulled = false;
    this.group.add(ceiling);
    this.ceiling = ceiling;

    // ---------------- the backdrop dome ----------------------------------
    const domeGeo = new THREE.SphereGeometry(420, 48, 32);
    this.domeMat = new THREE.ShaderMaterial({
      vertexShader: DOME_VERT,
      fragmentShader: DOME_FRAG,
      uniforms: {
        uDeep: { value: new THREE.Color(PAL.waterDeep) },
        uHaze: { value: new THREE.Color(PAL.distanceHaze) },
        uLight: { value: new THREE.Color(PAL.waterLight) },
        uAbyss: { value: new THREE.Color(PAL.fogAbyss) },
        uTime: { value: 0 },
      },
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    const dome = new THREE.Mesh(domeGeo, this.domeMat);
    dome.name = 'backdrop';
    dome.renderOrder = -100;
    dome.frustumCulled = false;
    this.group.add(dome);

    // ---------------- god rays -------------------------------------------
    this.rays = [];
    const rayGeo = new THREE.CylinderGeometry(1, 1, 1, 26, 16, true);
    SHAFTS.forEach((s, i) => {
      const mat = new THREE.ShaderMaterial({
        vertexShader: RAY_VERT,
        fragmentShader: RAY_FRAG,
        uniforms: {
          uTime: { value: 0 },
          uRayColor: { value: new THREE.Color(0xb6f7ff) },
          uCamPos: { value: new THREE.Vector3() },
          uPower: { value: s.power },
          uShaftSeed: { value: ((i * 0.37) % 1) },
        },
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        depthTest: true,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(rayGeo, mat);
      const topY = this.seaY + 2;
      const bottomY = -64;
      const h = topY - bottomY;
      mesh.scale.set(s.w * 0.5, h, s.w * 0.5);
      mesh.position.set(s.x + s.tilt * 26, bottomY + h * 0.5, s.z);
      mesh.rotation.z = s.tilt * 0.5;
      mesh.rotation.x = s.tilt * 0.18;
      mesh.renderOrder = 25;
      this.group.add(mesh);
      this.rays.push({ mesh, mat, base: s });
    });

    // ---------------- bubble columns -------------------------------------
    this.columns = [];
    const rng = makeRng(4242);
    VENTS.forEach((v) => {
      const count = 300;
      const geo = new THREE.BufferGeometry();
      const pos = new Float32Array(count * 3);
      const seed = new Float32Array(count * 2);
      for (let i = 0; i < count; i++) {
        pos[i * 3 + 0] = v.x + rng.gauss() * 2.2;
        pos[i * 3 + 1] = 0;
        pos[i * 3 + 2] = v.z + rng.gauss() * 2.2;
        seed[i * 2 + 0] = rng.next();
        seed[i * 2 + 1] = 0.4 + rng.next() * 0.9;
      }
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 2));
      const mat = new THREE.ShaderMaterial({
        vertexShader: /* glsl */ `
          uniform float uTime; uniform float uHeight;
          attribute vec2 aSeed;
          varying float vAlpha;
          void main(){
            float t = fract(aSeed.x + uTime * 0.045 * aSeed.y);
            vec3 p = position;
            p.x += sin(t * 19.0 + aSeed.x * 40.0) * (0.3 + t * 3.0);
            p.z += cos(t * 17.0 + aSeed.y * 30.0) * (0.3 + t * 2.8);
            p.y = t * uHeight + position.y;
            vec4 mv = modelViewMatrix * vec4(p, 1.0);
            gl_Position = projectionMatrix * mv;
            gl_PointSize = (2.0 + aSeed.y * 6.0) * (26.0 / max(-mv.z, 1.0));
            vAlpha = smoothstep(1.0, 0.86, t) * smoothstep(0.0, 0.05, t);
          }`,
        fragmentShader: /* glsl */ `
          varying float vAlpha;
          void main(){
            vec2 c = gl_PointCoord - 0.5;
            float r = length(c);
            if (r > 0.5) discard;
            float ring = smoothstep(0.5, 0.30, r) * (1.0 - smoothstep(0.34, 0.50, r) * 0.6);
            float hi = smoothstep(0.20, 0.0, length(c - vec2(-0.13, -0.13)));
            vec3 col = vec3(0.60, 0.95, 1.0) * (0.45 + hi * 2.2);
            gl_FragColor = vec4(col, ring * vAlpha * 0.7);
          }`,
        uniforms: { uTime: { value: 0 }, uHeight: { value: Math.min(v.h * 2.2, this.seaY - 4) } },
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const pts = new THREE.Points(geo, mat);
      pts.position.y = heightAt(v.x, v.z) + 0.6;
      pts.frustumCulled = false;
      pts.renderOrder = 12;
      this.group.add(pts);
      this.columns.push({ pts, mat });
    });
  }

  update(dt, camera) {
    this.time += dt;
    const t = this.time;
    this.ceilMat.uniforms.uTime.value = t;
    this.ceilMat.uniforms.uCamPos.value.copy(camera.position);
    this.domeMat.uniforms.uTime.value = t;

    for (const r of this.rays) {
      r.mat.uniforms.uTime.value = t;
      r.mat.uniforms.uCamPos.value.copy(camera.position);
      r.mesh.position.x = r.base.x + Math.sin(t * 0.13 + r.base.z) * 4.0;
      r.mesh.position.z = r.base.z + Math.cos(t * 0.11 + r.base.x) * 3.0;
    }
    for (const c of this.columns) c.mat.uniforms.uTime.value = t;
  }
}
