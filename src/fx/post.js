/* =============================================================================
   Post-processing.
   Three stages, all at half resolution or better for speed:

     1. bright pass  — isolate the light (the sea skin, the shafts, the glows)
     2. blur chain   — two separable Gaussian passes at 1/2 and 1/4 resolution
     3. composite    — bloom, underwater light scatter, depth grade, chromatic
                       fringe, tonemap, vignette and film grain in one shader

   The result reads as a pressurised, particulate medium rather than a blue
   filter: highlights bleed, the distance cools, the edges bend a little.
   ========================================================================== */

import * as THREE from 'three';

const QUAD_VERT = /* glsl */ `
varying vec2 vUv;
void main(){
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const BRIGHT_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D tDiffuse;
uniform float uThreshold;
uniform vec2 uTexel;
varying vec2 vUv;
void main(){
  // 4-tap downsample with a soft knee, so the bloom feeds on light not detail
  vec3 c = texture2D(tDiffuse, vUv + uTexel * vec2(-0.5, -0.5)).rgb;
  c += texture2D(tDiffuse, vUv + uTexel * vec2(0.5, -0.5)).rgb;
  c += texture2D(tDiffuse, vUv + uTexel * vec2(-0.5, 0.5)).rgb;
  c += texture2D(tDiffuse, vUv + uTexel * vec2(0.5, 0.5)).rgb;
  c *= 0.25;
  float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
  float knee = smoothstep(uThreshold, uThreshold + 0.35, lum);
  gl_FragColor = vec4(c * knee, 1.0);
}
`;

const BLUR_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D tDiffuse;
uniform vec2 uDir;          // (1/w, 0) or (0, 1/h)
varying vec2 vUv;
void main(){
  // 9-tap gaussian via 5 samples, linear-sampling the pairs between taps
  vec3 c = texture2D(tDiffuse, vUv).rgb * 0.227027;
  c += (texture2D(tDiffuse, vUv + uDir * 1.3846).rgb + texture2D(tDiffuse, vUv - uDir * 1.3846).rgb) * 0.316216;
  c += (texture2D(tDiffuse, vUv + uDir * 3.2308).rgb + texture2D(tDiffuse, vUv - uDir * 3.2308).rgb) * 0.070270;
  gl_FragColor = vec4(c, 1.0);
}
`;

const COMPOSITE_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D tDiffuse;
uniform sampler2D tBloom1;
uniform sampler2D tBloom2;
uniform float uTime;
uniform vec2 uResolution;
uniform float uBloom;
uniform float uVignette;
uniform float uGrain;
uniform float uAberration;
uniform float uExposure;
uniform float uDepthShift;
uniform float uScatter;
varying vec2 vUv;

float hash(vec2 p){
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

vec3 aces(vec3 x){
  const float a = 2.51, b = 0.03, c = 2.43, d = 0.59, e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

void main(){
  vec2 uv = vUv;
  vec2 c = uv - 0.5;
  float r2 = dot(c, c);

  // ---- chromatic aberration: a hair of prism toward the edges ----------
  vec2 off = c * uAberration * (0.35 + r2 * 3.2);
  vec3 col;
  col.r = texture2D(tDiffuse, uv + off).r;
  col.g = texture2D(tDiffuse, uv).g;
  col.b = texture2D(tDiffuse, uv - off).b;

  // ---- underwater light scatter: a wide radial smear from the sun patch --
  vec2 sunPos = vec2(0.5, 0.88);
  vec2 toSun = uv - sunPos;
  vec3 scatter = vec3(0.0);
  float wsum = 0.0;
  for (int i = 1; i <= 10; i++){
    float t = float(i) / 10.0;
    vec2 p = uv - toSun * t * 0.55;
    vec3 s = texture2D(tDiffuse, clamp(p, 0.001, 0.999)).rgb;
    float lum = dot(s, vec3(0.2126, 0.7152, 0.0722));
    float mask = smoothstep(0.30, 1.0, lum);
    float w = (1.0 - t) * mask;
    scatter += s * w;
    wsum += w;
  }
  scatter /= max(wsum, 0.0001);
  col += scatter * vec3(0.50, 0.85, 1.0) * uScatter * 0.30;

  // ---- bloom ----------------------------------------------------------
  vec3 bloom = texture2D(tBloom1, uv).rgb * 0.62 + texture2D(tBloom2, uv).rgb * 0.85;
  col += bloom * vec3(0.72, 0.94, 1.0) * uBloom;

  // ---- depth grade ----------------------------------------------------
  float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
  vec3 deepTint = vec3(0.22, 0.36, 0.66);
  float depthMask = smoothstep(0.40, 0.01, lum) * uDepthShift;
  col = mix(col, mix(col, deepTint, 0.55), depthMask * 0.55);

  // near, lit surfaces warm a touch — the sand must read gold, not grey
  float warmMask = smoothstep(0.30, 0.95, lum);
  col = mix(col, col * vec3(1.07, 1.0, 0.92), warmMask * 0.7);

  // ---- exposure + filmic tonemap --------------------------------------
  col *= uExposure;
  col = aces(col);
  col = pow(col, vec3(1.0 / 2.2));

  // ---- vignette -------------------------------------------------------
  float vig = smoothstep(1.05, 0.28, length(c * vec2(1.02, 1.18)));
  col *= mix(1.0, vig, 0.6 * uVignette);

  // ---- grain ----------------------------------------------------------
  float g = hash(uv * uResolution + fract(uTime) * 173.0) - 0.5;
  col += g * uGrain * (0.55 + 0.45 * (1.0 - lum));

  gl_FragColor = vec4(col, 1.0);
}
`;

export class Post {
  constructor(renderer, scene, camera) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;

    const size = renderer.getSize(new THREE.Vector2());
    const dpr = renderer.getPixelRatio();
    const W = Math.max(2, Math.floor(size.x * dpr));
    const H = Math.max(2, Math.floor(size.y * dpr));

    const rt = (w, h, extra = {}) =>
      new THREE.WebGLRenderTarget(w, h, {
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        format: THREE.RGBAFormat,
        type: THREE.HalfFloatType,
        depthBuffer: false,
        stencilBuffer: false,
        ...extra,
      });

    this.sceneRT = new THREE.WebGLRenderTarget(W, H, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      type: THREE.HalfFloatType,
      depthBuffer: true,
      stencilBuffer: false,
      // WebGL2 multisampling on the offscreen target — the whole scene is drawn
      // here, so this is where anti-aliasing has to happen
      samples: 4,
    });
    this.brightRT = rt(W >> 1, H >> 1);
    this.blurA = rt(W >> 1, H >> 1);
    this.blurB = rt(W >> 1, H >> 1);
    this.blurC = rt(W >> 2, H >> 2);
    this.blurD = rt(W >> 2, H >> 2);

    this.quadScene = new THREE.Scene();
    this.quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), null);
    this.quad.frustumCulled = false;
    this.quadScene.add(this.quad);

    this.brightMat = new THREE.ShaderMaterial({
      vertexShader: QUAD_VERT,
      fragmentShader: BRIGHT_FRAG,
      uniforms: {
        tDiffuse: { value: this.sceneRT.texture },
        uThreshold: { value: 0.72 },
        uTexel: { value: new THREE.Vector2(1 / W, 1 / H) },
      },
      depthTest: false,
      depthWrite: false,
    });
    this.blurMat = new THREE.ShaderMaterial({
      vertexShader: QUAD_VERT,
      fragmentShader: BLUR_FRAG,
      uniforms: {
        tDiffuse: { value: null },
        uDir: { value: new THREE.Vector2() },
      },
      depthTest: false,
      depthWrite: false,
    });
    this.compMat = new THREE.ShaderMaterial({
      vertexShader: QUAD_VERT,
      fragmentShader: COMPOSITE_FRAG,
      uniforms: {
        tDiffuse: { value: this.sceneRT.texture },
        tBloom1: { value: this.blurB.texture },
        tBloom2: { value: this.blurD.texture },
        uTime: { value: 0 },
        uResolution: { value: new THREE.Vector2(W, H) },
        uBloom: { value: 0.70 },
        uVignette: { value: 1.0 },
        uGrain: { value: 0.040 },
        uAberration: { value: 0.0018 },
        uExposure: { value: 0.92 },
        uDepthShift: { value: 0.30 },
        uScatter: { value: 0.9 },
      },
      depthTest: false,
      depthWrite: false,
    });

    this.time = 0;
  }

  /** Halve the offscreen resolution when the device can't hold the frame rate. */
  setResolutionScale(scale) {
    const base = this._baseSize || (this._baseSize = {
      w: this.sceneRT.width / (this._dpr || 1),
      h: this.sceneRT.height / (this._dpr || 1),
      dpr: this._dpr || 1,
    });
    this.setSize(base.w, base.h, base.dpr * scale);
  }

  setSize(w, h, dpr) {
    this._dpr = dpr;
    this._baseSize = { w, h, dpr };
    const W = Math.max(2, Math.floor(w * dpr));
    const H = Math.max(2, Math.floor(h * dpr));
    this.sceneRT.setSize(W, H);
    this.brightRT.setSize(W >> 1, H >> 1);
    this.blurA.setSize(W >> 1, H >> 1);
    this.blurB.setSize(W >> 1, H >> 1);
    this.blurC.setSize(W >> 2, H >> 2);
    this.blurD.setSize(W >> 2, H >> 2);
    this.brightMat.uniforms.uTexel.value.set(1 / W, 1 / H);
    this.compMat.uniforms.uResolution.value.set(W, H);
  }

  blit(material, target) {
    this.quad.material = material;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.quadScene, this.quadCam);
  }

  render(dt) {
    this.time += dt;
    const r = this.renderer;

    // 1. the level
    r.setRenderTarget(this.sceneRT);
    r.clear();
    r.render(this.scene, this.camera);

    // 2. bright pass at half res
    this.blit(this.brightMat, this.brightRT);

    // 3. blur chain
    const bm = this.blurMat;
    const half = this.brightRT.width;

    bm.uniforms.tDiffuse.value = this.brightRT.texture;
    bm.uniforms.uDir.value.set(1.0 / half, 0);
    this.blit(bm, this.blurA);

    bm.uniforms.tDiffuse.value = this.blurA.texture;
    bm.uniforms.uDir.value.set(0, 1.0 / this.brightRT.height);
    this.blit(bm, this.blurB);

    // second, wider octave
    bm.uniforms.tDiffuse.value = this.blurB.texture;
    bm.uniforms.uDir.value.set(2.0 / half, 0);
    this.blit(bm, this.blurC);

    bm.uniforms.tDiffuse.value = this.blurC.texture;
    bm.uniforms.uDir.value.set(0, 2.0 / this.brightRT.height);
    this.blit(bm, this.blurD);

    // 4. composite to the canvas
    this.compMat.uniforms.uTime.value = this.time;
    this.blit(this.compMat, null);
  }
}
