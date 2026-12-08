// ============================================================================
// Shared GLSL library + terrain function for "The Inverted Sea"
// Everything here is WebGL2-safe GLSL ES 1.00 (three.js rewrites to ES 3.00).
// ============================================================================

export const NOISE_GLSL = /* glsl */`
  float hash21(vec2 p){
    p = fract(p * vec2(234.34, 435.345));
    p += dot(p, p + 34.23);
    return fract(p.x * p.y);
  }
  float vnoise(vec2 p){
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }
  float fbm(vec2 p){
    float v = 0.0, a = 0.5;
    for (int i = 0; i < 4; i++){ v += a * vnoise(p); p *= 2.03; a *= 0.5; }
    return v;
  }
  float fbm5(vec2 p){
    float v = 0.0, a = 0.5;
    for (int i = 0; i < 5; i++){ v += a * vnoise(p); p *= 2.07; a *= 0.5; }
    return v;
  }
`;

// Classic iterative caustic web (Hoskins-style), tuned for tileable sea floors.
export const CAUSTIC_GLSL = /* glsl */`
  vec3 causticPattern(vec2 uv, float time){
    vec2 p = mod(uv * 6.28318, 6.28318) - 250.0;
    vec2 i = p;
    float c = 1.0;
    float inten = 0.0045;
    for (int n = 0; n < 4; n++){
      float t = time * (1.0 - (3.5 / float(n + 1)));
      i = p + vec2(cos(t - i.x) + sin(t + i.y), sin(t - i.y) + cos(t + i.x));
      c += 1.0 / length(vec2(p.x / (sin(i.x + t) / inten), p.y / (cos(i.y + t) / inten)));
    }
    c /= 4.0;
    c = 1.17 - pow(c, 1.4);
    float v = pow(abs(c), 7.0);
    return vec3(v, v * 0.98, v * 0.86);
  }
`;

// ---------------------------------------------------------------------------
// Terrain: single source of truth shared by the seabed mesh and all placement.
// ---------------------------------------------------------------------------
export function terrainHeight(x, z) {
  // Broad dunes
  let h = Math.sin(x * 0.042) * Math.cos(z * 0.048) * 1.5
        + Math.sin(x * 0.013 + 1.7) * Math.cos(z * 0.017) * 2.3
        + Math.sin((x + z) * 0.085) * 0.35;
  // Diagonal trench / canyon (the deep chasm of the reference art)
  const d = Math.abs(x * 0.6 + z * 0.8 - 6) / 15;
  h += Math.exp(-d * d * 2.0) * -8.0;
  // Soft canyon shoulders
  h += Math.exp(-Math.pow((d - 1.35) * 2.4, 2.0)) * 2.2;
  // Rock mounds / reef plateaus
  h += Math.exp(-((x - 40) ** 2 + (z + 32) ** 2) / 420) * 3.4;
  h += Math.exp(-((x + 46) ** 2 + (z - 30) ** 2) / 460) * 3.8;
  h += Math.exp(-((x - 12) ** 2 + (z - 58) ** 2) / 340) * 2.8;
  h += Math.exp(-((x + 20) ** 2 + (z + 54) ** 2) / 380) * 3.0;
  h += Math.exp(-((x - 62) ** 2 + (z - 8) ** 2) / 300) * 2.4;
  // Rim rise → the world feels enclosed by distant walls
  const r = Math.sqrt(x * x + z * z);
  h += Math.max(0, (r - 92) * 0.14);
  h += Math.max(0, (r - 118) * 0.55);
  return h;
}

// ---------------------------------------------------------------------------
// The water ceiling. Seen from below: total internal reflection outside the
// Snell window, a bright refracted sky window inside it, plus the caustic web
// dancing across the underside.
// ---------------------------------------------------------------------------
export const WATER_CEILING_VERT = /* glsl */`
  uniform float uTime;
  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec3 vNormalW;
  varying float vWaveH;
  ${NOISE_GLSL}
  void main(){
    vUv = uv;
    vec3 pos = position;
    // Local XY plane; local +Z becomes world -Y once rotated flat.
    vec2 q = pos.xy;
    float w = sin(q.x * 0.16 + uTime * 0.85) * 0.55
            + sin(q.y * 0.21 - uTime * 0.65) * 0.45
            + sin((q.x + q.y) * 0.07 + uTime * 0.45) * 0.85
            + sin(length(q - vec2(30.0, -20.0)) * 0.12 - uTime * 1.1) * 0.35;
    vWaveH = w;
    pos.z += w;
    vec4 wp = modelMatrix * vec4(pos, 1.0);
    vWorldPos = wp.xyz;
    // Analytic-ish normal from the wave derivatives
    float dx = cos(q.x * 0.16 + uTime * 0.85) * 0.16 * 0.55
             + cos((q.x + q.y) * 0.07 + uTime * 0.45) * 0.07 * 0.85;
    float dy = -cos(q.y * 0.21 - uTime * 0.65) * 0.21 * 0.45
             + cos((q.x + q.y) * 0.07 + uTime * 0.45) * 0.07 * 0.85;
    vec3 nLocal = normalize(vec3(-dx, -dy, 1.0));
    vNormalW = normalize(mat3(modelMatrix) * nLocal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const WATER_CEILING_FRAG = /* glsl */`
  uniform float uTime;
  uniform vec3 uSunDir;
  uniform float uCausticStrength;
  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec3 vNormalW;
  varying float vWaveH;
  ${NOISE_GLSL}
  ${CAUSTIC_GLSL}
  void main(){
    vec3 n = normalize(vNormalW);
    vec3 viewDir = normalize(cameraPosition - vWorldPos);

    // ---- Snell's window: from below, the sky is only visible in a cone
    float cosT = clamp(dot(viewDir, n), 0.0, 1.0);
    float snell = smoothstep(0.60, 0.80, cosT);

    // ---- mirrored deep water (outside the window)
    float nz = fbm(vWorldPos.xz * 0.06 + uTime * 0.02);
    vec3 deepMirror = mix(vec3(0.015, 0.20, 0.30), vec3(0.05, 0.40, 0.50), nz);
    // caustic web, strongest on the ripples
    vec3 ca = causticPattern(vWorldPos.xz * 0.05, uTime * 0.5);
    deepMirror += ca * vec3(0.55, 0.95, 1.0) * uCausticStrength * 0.9;
    // silver ripple shimmer from reflected light
    float sheen = pow(max(dot(reflect(-viewDir, n), normalize(uSunDir)), 0.0), 12.0);
    deepMirror += vec3(0.55, 0.85, 0.92) * sheen * 0.9;

    // ---- refracted sky inside the window
    vec2 skyUv = vWorldPos.xz * 0.004 + n.xz * 0.20;
    float clouds = fbm5(skyUv * 6.0 + uTime * 0.01);
    vec3 sky = mix(vec3(0.62, 0.86, 0.95), vec3(0.98, 0.99, 0.96), smoothstep(0.42, 0.85, clouds));
    // sun bloom in the window
    float sunSpot = smoothstep(0.55, 0.98, fbm(vWorldPos.xz * 0.02 + 3.7 - uTime * 0.01));
    sky += vec3(1.0, 0.95, 0.78) * sunSpot * 1.4;
    sky += ca * vec3(0.9, 1.0, 1.0) * 0.35;

    vec3 col = mix(deepMirror, sky, snell);

    // ---- wave-crest foam lace on the underside
    float foam = smoothstep(0.86, 1.55, vWaveH) * smoothstep(0.45, 0.9, fbm(vWorldPos.xz * 0.55 + uTime * 0.06));
    col = mix(col, vec3(0.88, 0.98, 1.0), foam * 0.45 * uCausticStrength);

    // ---- depth fog: the far ceiling melts into open water
    float dist = length(cameraPosition - vWorldPos);
    float fog = 1.0 - exp(-pow(dist * 0.0075, 2.0));
    col = mix(col, vec3(0.035, 0.30, 0.40), fog * 0.85);

    gl_FragColor = vec4(col, 1.0);
  }
`;

// ---------------------------------------------------------------------------
// Volumetric shaft of light. Fades at silhouette edges and at both ends.
// ---------------------------------------------------------------------------
export const GODRAY_VERT = /* glsl */`
  varying vec2 vUv;
  varying vec3 vNormalW;
  varying vec3 vWorldPos;
  void main(){
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vNormalW = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const GODRAY_FRAG = /* glsl */`
  uniform float uTime;
  uniform float uIntensity;
  uniform float uSeed;
  uniform float uHeight;
  varying vec2 vUv;
  varying vec3 vNormalW;
  varying vec3 vWorldPos;
  ${NOISE_GLSL}
  void main(){
    vec3 viewDir = normalize(cameraPosition - vWorldPos);
    // soft silhouette: shaft is thinnest-looking at the edges
    float edge = pow(1.0 - abs(dot(normalize(vNormalW), viewDir)), 1.6);

    // fade with depth from the surface (vUv.y == 0 at top, 1 at bottom)
    float depthFade = pow(1.0 - vUv.y, 1.5) * 0.85 + 0.15;

    // drifting dust motes / shimmer inside the shaft
    float striation = 0.62 + 0.38 * fbm(vec2(vUv.x * 9.0 + uSeed, vUv.y * 3.0 - uTime * 0.10));
    float flicker = 0.80 + 0.20 * sin(uTime * 0.55 + uSeed * 4.0);
    float shaft = smoothstep(0.0, 0.16, vUv.x) * (1.0 - smoothstep(0.84, 1.0, vUv.x));

    float a = edge * depthFade * striation * flicker * shaft * uIntensity;
    vec3 col = mix(vec3(0.55, 0.90, 0.98), vec3(1.0, 0.97, 0.86), pow(1.0 - vUv.y, 2.2));
    gl_FragColor = vec4(col * a, a);
  }
`;

// ---------------------------------------------------------------------------
// Shared underwater helpers injected into MeshStandardMaterial via onBeforeCompile
// ---------------------------------------------------------------------------
export const CAUSTIC_INJECT_VERT_COMMON = /* glsl */`
  varying vec3 vWPos;
  uniform float uTime;
`;

export const CAUSTIC_INJECT_VERT_BODY = /* glsl */`
  {
    vec4 wp4 = vec4(transformed, 1.0);
    #ifdef USE_INSTANCING
      wp4 = instanceMatrix * wp4;
    #endif
    vWPos = (modelMatrix * wp4).xyz;
  }
`;

export const CAUSTIC_INJECT_FRAG_COMMON = /* glsl */`
  varying vec3 vWPos;
  uniform float uTime;
  uniform float uCausticStrength;
  uniform float uCausticScale;
  ${CAUSTIC_GLSL}
  ${NOISE_GLSL}
`;

// Caustics fall off with height above the seabed, plus algae / silt tinting.
export const CAUSTIC_INJECT_FRAG_BODY = /* glsl */`
  {
    vec3 ca = causticPattern(vWPos.xz * uCausticScale, uTime * 0.55);
    float hFade = 1.0 - smoothstep(0.0, 16.0, vWPos.y);
    totalEmissiveRadiance += ca * vec3(0.42, 0.80, 0.92) * uCausticStrength * (0.25 + 0.55 * hFade);
    float alg = fbm(vWPos.xz * 0.05 + vWPos.y * 0.07);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.15, 0.30, 0.21), smoothstep(0.52, 0.88, alg) * 0.35);
  }
`;
