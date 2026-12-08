/* =============================================================================
   Shared GLSL building blocks — every material in ABYSSAL HOLLOW composes from
   these chunks so the entire level shares one coherent atmosphere model.
   ========================================================================== */

export const NOISE = /* glsl */ `
float hash12(vec2 p){
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float hash13(vec3 p3){
  p3 = fract(p3 * 0.1031);
  p3 += dot(p3, p3.zyx + 31.32);
  return fract((p3.x + p3.y) * p3.z);
}
vec3 hash33(vec3 p3){
  p3 = fract(p3 * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yxz + 33.33);
  return fract((p3.xxy + p3.yxx) * p3.zyx);
}
float vnoise2(vec2 p){
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash12(i);
  float b = hash12(i + vec2(1.0, 0.0));
  float c = hash12(i + vec2(0.0, 1.0));
  float d = hash12(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
float vnoise3(vec3 p){
  vec3 i = floor(p), f = fract(p);
  vec3 u = f * f * (3.0 - 2.0 * f);
  float n000 = hash13(i);
  float n100 = hash13(i + vec3(1.0, 0.0, 0.0));
  float n010 = hash13(i + vec3(0.0, 1.0, 0.0));
  float n110 = hash13(i + vec3(1.0, 1.0, 0.0));
  float n001 = hash13(i + vec3(0.0, 0.0, 1.0));
  float n101 = hash13(i + vec3(1.0, 0.0, 1.0));
  float n011 = hash13(i + vec3(0.0, 1.0, 1.0));
  float n111 = hash13(i + vec3(1.0, 1.0, 1.0));
  return mix(
    mix(mix(n000, n100, u.x), mix(n010, n110, u.x), u.y),
    mix(mix(n001, n101, u.x), mix(n011, n111, u.x), u.y),
    u.z);
}
float fbm2(vec2 p, int oct){
  float a = 0.5, s = 0.0;
  for(int i = 0; i < 6; i++){
    if(i >= oct) break;
    s += a * vnoise2(p);
    p = p * 2.03 + vec2(13.1, 7.7);
    a *= 0.5;
  }
  return s;
}
float fbm3(vec3 p, int oct){
  float a = 0.5, s = 0.0;
  for(int i = 0; i < 6; i++){
    if(i >= oct) break;
    s += a * vnoise3(p);
    p = p * 2.02 + vec3(11.3, 5.1, 9.7);
    a *= 0.5;
  }
  return s;
}
// ridged variant — sharp crests, great for rock strata and coral brains
float ridge2(vec2 p, int oct){
  float a = 0.5, s = 0.0;
  for(int i = 0; i < 6; i++){
    if(i >= oct) break;
    float n = 1.0 - abs(vnoise2(p) * 2.0 - 1.0);
    s += a * n * n;
    p = p * 2.07 + vec2(3.3, 9.1);
    a *= 0.5;
  }
  return s;
}
float ridge3(vec3 p, int oct){
  float a = 0.5, s = 0.0;
  for(int i = 0; i < 6; i++){
    if(i >= oct) break;
    float n = 1.0 - abs(vnoise3(p) * 2.0 - 1.0);
    s += a * n * n;
    p = p * 2.05 + vec3(3.3, 9.1, 1.7);
    a *= 0.5;
  }
  return s;
}
`;

/* ---------------------------------------------------------------------------
   Underwater caustics. Two scrolling, domain-warped interference lattices are
   sharpened into thin bright ridges — the light net you see on a reef floor.
   ------------------------------------------------------------------------ */
export const CAUSTICS = /* glsl */ `
float causticLayer(vec2 p, float t){
  p += vec2(fbm2(p * 0.55 + t * 0.05, 3), fbm2(p * 0.55 - t * 0.04, 3)) * 1.15;
  float a = sin(p.x * 1.7 + sin(p.y * 1.31 + t * 0.9) * 1.4 + t * 0.7);
  float b = sin(p.y * 1.7 + sin(p.x * 1.53 - t * 0.8) * 1.4 - t * 0.6);
  return pow(clamp(1.0 - abs(a * b), 0.0, 1.0), 4.0);
}
float caustics(vec2 worldXZ, float t){
  vec2 p = worldXZ * 0.115;
  float c1 = causticLayer(p + vec2(t * 0.06, -t * 0.045), t * 0.9);
  float c2 = causticLayer(p * 1.63 + vec2(-t * 0.09, t * 0.05) + 4.7, t * 1.37 + 2.1);
  float c3 = causticLayer(p * 0.47 + vec2(t * 0.03, t * 0.02) + 11.3, t * 0.62 + 5.3);
  return c1 * 0.75 + c2 * 0.42 + c3 * 0.55;
}
// height attenuation: the light net softens as the floor sinks into the deep
float causticFalloff(float y){
  return smoothstep(-46.0, 4.0, y) * 0.85 + 0.15;
}
`;

/* ---------------------------------------------------------------------------
   Atmosphere: exponential-squared depth fog tinted by a vertical gradient, so
   looking up fades to luminous cyan and looking into the abyss fades to ink.
   ------------------------------------------------------------------------ */
export const ATMOS = /* glsl */ `
uniform vec3 uFogDepth;
uniform vec3 uFogMid;
uniform vec3 uFogLight;
uniform float uFogDensity;
uniform vec3 uCamPos;
uniform float uTime;

vec3 atmosphere(vec3 worldPos, vec3 viewDir){
  vec3 dir = normalize(viewDir);
  float up = clamp(dir.y * 0.5 + 0.5, 0.0, 1.0);
  vec3 tint = mix(uFogDepth, uFogMid, smoothstep(0.05, 0.55, up));
  tint = mix(tint, uFogLight, smoothstep(0.62, 1.0, up) * 0.85);
  return tint;
}
vec3 applyAtmos(vec3 color, vec3 worldPos, vec3 viewDir){
  float dist = length(worldPos - uCamPos);
  float f = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
  f = clamp(f, 0.0, 0.985);
  // height-based extra density in the deeps
  float depth = clamp(-worldPos.y / 60.0, 0.0, 1.0);
  f = clamp(f + depth * 0.28 * smoothstep(20.0, 120.0, dist), 0.0, 0.99);
  return mix(color, atmosphere(worldPos, viewDir), f);
}
`;

/* ---------------------------------------------------------------------------
   Shared scene lighting. Sun comes from the surface above (as a broad sheet of
   down-welling light), with a cool bounce from the depths.
   ------------------------------------------------------------------------ */
export const LIGHTING = /* glsl */ `
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uWaterColor;
uniform vec3 uDeepColor;
uniform vec3 uBounceColor;
uniform float uCausticStrength;

vec3 shadeSurface(
  vec3 baseColor, vec3 N, vec3 V, vec3 worldPos,
  float roughness, float specAmount, float causticAmount,
  float rimAmount, float translucency, float ao){
  vec3 L = normalize(uSunDir);
  vec3 H = normalize(L + V);
  float ndl = dot(N, L);
  float wrap = clamp((ndl + 0.42) / 1.42, 0.0, 1.0);
  wrap = pow(wrap, 1.35);

  // Ambient hemisphere. In a scattering medium there is no black shadow: light
  // arrives from every direction, so vertical faces keep a solid base tone and
  // only true undersides sink toward the depth colour.
  float up = N.y * 0.5 + 0.5;
  vec3 ambient = mix(uDeepColor * 0.85, uWaterColor * 0.82, clamp(N.y * 0.75 + 0.45, 0.0, 1.0));
  ambient += uWaterColor * 0.20;                 // omnidirectional scatter floor

  // caustic net dances on surfaces that face up, far weaker on walls
  float ca = caustics(worldPos.xz, uTime) * causticFalloff(worldPos.y);
  ca *= smoothstep(-0.2, 0.95, N.y);
  ca *= causticAmount;

  // strong forward scatter when looking toward the light
  float scatter = pow(clamp(dot(-V, L) * 0.5 + 0.5, 0.0, 1.0), 3.0);

  vec3 diffuse = baseColor * (ambient * ao * 0.95 + uSunColor * wrap * (1.05 + 1.9 * ca));
  diffuse += baseColor * uWaterColor * scatter * 0.22;

  // wet specular sheen
  float gloss = mix(120.0, 12.0, clamp(roughness, 0.0, 1.0));
  float spec = pow(max(dot(N, H), 0.0), gloss) * specAmount;
  vec3 specCol = uSunColor * spec * (0.55 + 0.9 * ca);

  // translucency: flesh glows when light passes through it from behind
  float back = pow(clamp(dot(-N, L) * 0.5 + 0.5, 0.0, 1.0), 2.0);
  vec3 trans = baseColor * uSunColor * back * translucency * 0.55;

  // bounce: the bright sand floor throws warm light up onto undersides
  float under = clamp(-N.y, 0.0, 1.0);
  vec3 bounce = baseColor * uBounceColor * under * 0.55 * ao;

  // grazing rim picks up the surrounding water colour
  float fres = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 3.5);
  vec3 rim = uWaterColor * fres * rimAmount;

  vec3 col = diffuse + specCol + trans + bounce + rim;
  col *= ao;
  return col;
}
`;

/* simple 3-light point glow rig, used by eels, jellyfish and vents */
export const POINT_GLOW = /* glsl */ `
uniform vec3 uGlowPos;
uniform vec3 uGlowColor;
uniform float uGlowPower;
vec3 pointGlow(vec3 worldPos, vec3 N, float falloff){
  vec3 d = uGlowPos - worldPos;
  float dist = length(d);
  float atten = uGlowPower / (1.0 + dist * dist * falloff);
  float ndl = clamp(dot(N, normalize(d)) * 0.5 + 0.5, 0.0, 1.0);
  return uGlowColor * atten * ndl;
}
`;

export const VERTEX_NOISE = /* glsl */ `
// cheap CPU-free wind: layered sines + a slow noise, offset by instance seed
vec3 swayOffset(vec3 pos, float time, float stiffness, float phase){
  float h = clamp(pos.y * stiffness, 0.0, 1.0);
  float bend = h * h;
  float s1 = sin(time * 0.62 + phase + pos.y * 0.19);
  float s2 = sin(time * 0.37 + phase * 1.7 + pos.y * 0.07);
  float s3 = sin(time * 1.13 + phase * 2.3 + pos.y * 0.31);
  return vec3(s1 * 0.55 + s3 * 0.12, s2 * 0.06, s2 * 0.4 + s3 * 0.1) * bend;
}
`;

export const FISH_NOISE = /* glsl */ `
// tail-beat travelling wave along a body: head at +x, tail at -x
vec3 bodyWave(vec3 pos, float time, float freq, float amp, float phase, float tailStart){
  float along = clamp((tailStart - pos.x) / max(tailStart * 2.0, 0.001), 0.0, 1.0);
  float w = sin(time * freq - pos.x * 2.4 + phase) * amp * along * along;
  return vec3(0.0, 0.0, w);
}
`;
