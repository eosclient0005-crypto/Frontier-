/*============================================================================================================================================
                                                XPARTICLEWALLPAPERS.JS
============================================================================================================================================*/
// ✨ GPU XParticles-style automotive wallpaper engine — curl-advected silk, fiber-optic arcs,
//    breaking-wave filaments, petal fountains, vortices & lens-bokeh particle clouds.
//    Renders behind the transparent ControlVehicle WebGL2 surface with zero network dependencies.

import * as THREE from "three";

export const XParticleWallpaperCatalog = [
    {
        id: "off", mode: 0, name: "Midnight Glass", tagline: "Clean factory dark glass · particles paused",
        family: "Minimal", icon: "fa-circle-half-stroke", seedTime: 12.0,
        colors: ["#151a22", "#080a0e", "#3a414c", "#ff7a1a"], css: "radial-gradient(ellipse at 38% 46%, #151a22, #06080c 70%)"
    },
    {
        id: "koi", mode: 1, name: "Silk Koi", tagline: "Swimming particle koi · amber belly silk, periwinkle dorsal veil & fan tail",
        family: "Organic", icon: "fa-fish-fins", seedTime: 21.4, ref: "2fce",
        colors: ["#ff9f45", "#5e9dff", "#ad85ff", "#ffd27a"], css: "radial-gradient(ellipse at 38% 55%, #2b1f2e, #05070d 72%)"
    },
    {
        id: "halo", mode: 2, name: "Fiber Halo", tagline: "Concentric ice-cyan optical filaments with shallow-focus bokeh beads",
        family: "Fiber", icon: "fa-circle-nodes", seedTime: 16.8, ref: "f99a",
        colors: ["#d9f4f7", "#9ed3dc", "#f2fbfc", "#6f9aa4"], css: "radial-gradient(ellipse at 30% 90%, #2b3a40, #12181b 70%)"
    },
    {
        id: "crest", mode: 3, name: "Abyssal Crest", tagline: "Combed cobalt currents breaking into an ice-white particle lip & spray",
        family: "Fluid", icon: "fa-water", seedTime: 14.2, ref: "7d01",
        colors: ["#1d8fff", "#bfeaff", "#0b4fd6", "#e8f7ff"], css: "linear-gradient(100deg, #0a3d8f 0%, #041c4e 45%, #020824 72%)"
    },
    {
        id: "bloom", mode: 4, name: "Emerald Bloom", tagline: "Beaded cyan core, luminous pearl ring & green-cyan petal fountains",
        family: "Organic", icon: "fa-spa", seedTime: 18.6, ref: "ade5",
        colors: ["#2bff88", "#22c8ff", "#9dffb8", "#0f7fa8"], css: "radial-gradient(ellipse at 40% 45%, #0c4a3c, #03121a 70%)"
    },
    {
        id: "vortex", mode: 5, name: "Solar Vortex", tagline: "Logarithmic copper-gold accretion lanes with glacial rim sparks",
        family: "Vortex", icon: "fa-meteor", seedTime: 19.5,
        colors: ["#ff9a3c", "#ffd58a", "#67d5ff", "#c2571b"], css: "radial-gradient(circle at 34% 50%, #3b1f12, #07070b 68%)"
    },
    {
        id: "aurora", mode: 6, name: "Aurora Veil", tagline: "Folded ion curtains · violet, glacier teal & rising photon rain",
        family: "Fluid", icon: "fa-wind", seedTime: 23.1,
        colors: ["#8b7bff", "#39e6c3", "#c9b8ff", "#2b7de9"], css: "linear-gradient(160deg, #1b1840, #06282c 55%, #04070d)"
    },
    {
        id: "tide", mode: 7, name: "Neon Double Helix", tagline: "Intertwined coral-orchid & cyan silk ribbons frayed by curl noise",
        family: "Organic", icon: "fa-atom", seedTime: 17.3,
        colors: ["#ff5d8f", "#4fd8ff", "#c49bff", "#ffb3c8"], css: "radial-gradient(ellipse at 40% 50%, #2b1230, #05060d 72%)"
    },
    {
        id: "monsoon", mode: 8, name: "Photon Monsoon", tagline: "Diagonal silver-cyan light fibers, sliding droplets & soft lens orbs",
        family: "Fiber", icon: "fa-bolt", seedTime: 15.9,
        colors: ["#e6f4ff", "#8ec5ff", "#ffffff", "#5b7fa6"], css: "linear-gradient(135deg, #182230, #080b11 65%)"
    },
    {
        id: "reef", mode: 9, name: "Spectral Plankton", tagline: "Tri-vortex micro-particle shoal · peach, aqua, mint & violet shimmer",
        family: "Vortex", icon: "fa-burst", seedTime: 20.7,
        colors: ["#ffb08a", "#54e0ff", "#b78bff", "#7dffc8"], css: "radial-gradient(ellipse at 36% 48%, #152836, #05070c 70%)"
    },
    {
        id: "pulse", mode: 10, name: "Accent Resonance", tagline: "HMI-accent waveform rings & spectrum particles synced to media",
        family: "Reactive", icon: "fa-wave-square", seedTime: 13.7,
        colors: ["#ff7a1a", "#ffd08a", "#38bdf8", "#fff3e0"], css: "radial-gradient(ellipse at 35% 52%, #2b170c, #06070b 72%)", reactive: true
    }
];

export const XParticleWallpaperDefaults = Object.freeze({
    id: "koi",
    speed: 1.0,
    intensity: 0.95,
    bokeh: 0.85,
    density: 1.0,
    accentSync: false,
    beatSync: true,
    calmDrive: true
});

export function GetXParticleWallpaper(id) {
    return XParticleWallpaperCatalog.find(w => w.id === id) || XParticleWallpaperCatalog[1];
}

export function SanitizeWallpaperPrefs(raw = {}) {
    const d = XParticleWallpaperDefaults;
    const clamp01 = (v, fb) => Number.isFinite(+v) ? Math.max(0, Math.min(1, +v)) : fb;
    return {
        id: XParticleWallpaperCatalog.some(w => w.id === raw.id) ? raw.id : d.id,
        speed: Number.isFinite(+raw.speed) ? Math.max(0.15, Math.min(2.5, +raw.speed)) : d.speed,
        intensity: Number.isFinite(+raw.intensity) ? Math.max(0.2, Math.min(1.4, +raw.intensity)) : d.intensity,
        bokeh: clamp01(raw.bokeh, d.bokeh),
        density: Number.isFinite(+raw.density) ? Math.max(0.2, Math.min(1, +raw.density)) : d.density,
        accentSync: typeof raw.accentSync === "boolean" ? raw.accentSync : d.accentSync,
        beatSync: typeof raw.beatSync === "boolean" ? raw.beatSync : d.beatSync,
        calmDrive: typeof raw.calmDrive === "boolean" ? raw.calmDrive : d.calmDrive
    };
}

const SHARED_GLSL = /* glsl */`
    #define TAU 6.28318530718
    #define PI  3.14159265359

    float hash11(float p) {
        p = fract(p * 0.1031);
        p *= p + 33.33;
        p *= p + p;
        return fract(p);
    }
    float hash21(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * 0.1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
    }
    vec2 hash22(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.xx + p3.yz) * p3.zy);
    }
    mat2 rot2(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }

    float vnoise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
    }
    float fbm(vec2 p) {
        float v = 0.0, a = 0.5;
        mat2 m = mat2(1.6, 1.2, -1.2, 1.6);
        for (int i = 0; i < 4; i++) {
            v += a * vnoise(p);
            p = m * p + vec2(3.1, 1.7);
            a *= 0.5;
        }
        return v;
    }
    vec2 curl2(vec2 p) {
        float e = 0.09;
        float n1 = vnoise(p + vec2(0.0, e));
        float n2 = vnoise(p - vec2(0.0, e));
        float n3 = vnoise(p + vec2(e, 0.0));
        float n4 = vnoise(p - vec2(e, 0.0));
        return vec2(n1 - n2, n4 - n3) / (2.0 * e);
    }

    // ── Silk Koi anatomy (s = 0 tail tip -> 1 snout) ─────────────────────────
    vec2 KoiSpine(float s, float t, vec2 ptr) {
        float xs = mix(-1.34, 0.76, s) + sin(t * 0.24) * 0.06 + ptr.x * 0.06;
        // Serpentine swim wave: broad tail sweep, calm head
        float amp = mix(0.22, 0.05, smoothstep(0.05, 0.92, s));
        float y = -0.06 + (s - 0.46) * 0.34 + amp * sin(s * 4.9 - t * 1.05) + sin(t * 0.42) * 0.035 + ptr.y * 0.05;
        return vec2(xs, y);
    }
    vec2 KoiTangent(float s, float t, vec2 ptr) {
        return normalize(KoiSpine(min(s + 0.005, 1.0), t, ptr) - KoiSpine(max(s - 0.005, 0.0), t, ptr));
    }
    float KoiWidth(float s, float t) {
        // Plump koi shoulder/belly (s ~ 0.62), narrow caudal wrist (s ~ 0.23), blunt rounded head
        float trunk = 0.255 * exp(-pow((s - 0.62) / 0.24, 2.0));
        float head  = 0.165 * exp(-pow((s - 0.87) / 0.10, 2.0));
        float wrist = 0.052 * exp(-pow((s - 0.23) / 0.08, 2.0));
        float snoutCap = sqrt(max(0.18, 1.0 - pow(max(0.0, (s - 0.955) / 0.045), 2.0)));
        float body = max(trunk, max(head * 1.06, wrist)) * (s > 0.955 ? snoutCap : 1.0);
        // Two-lobed butterfly-koi caudal veil with central notch at s = 0
        float lobe = 0.24 + 0.10 * sin(t * 1.5 + s * 7.0);
        float tail = mix(lobe, 0.055, smoothstep(0.0, 0.24, s));
        return s < 0.24 ? max(tail, body) : body;
    }
    float KoiTailNotch(float s, float v) {
        // Notch between upper & lower caudal lobes near trailing edge
        return smoothstep(0.22, 0.0, s) * smoothstep(0.30, 0.02, abs(v)) * smoothstep(0.18, 0.0, s);
    }
    vec3 KoiPalette(float s, float v, float t, vec3 colA, vec3 colB, vec3 colC, vec3 colD) {
        // Domain-warped marbling: molten gold islands woven through periwinkle & violet silk
        vec2 q = vec2(s * 3.1 - t * 0.06, v * 1.15);
        float w1 = fbm(q + vec2(0.0, fbm(q * 1.6 + 2.7) * 1.4));
        float w2 = fbm(q * 1.9 + vec2(w1 * 2.2, 5.1));
        float goldMask = smoothstep(0.40, 0.59, w1 + 0.17 * sin(s * 7.4 - v * 2.8) - v * 0.10);
        vec3 cool = mix(colB, colC, smoothstep(0.3, 0.75, w2));
        vec3 warm = mix(colA, colD, smoothstep(0.45, 0.85, w2));
        vec3 c = mix(cool, warm, goldMask);
        // Cylindrical torso lighting: lit near-side fold, shaded far flank, bright dorsal ridge
        float nz = sqrt(max(0.0, 1.0 - min(1.0, v * v)));
        float shade = 0.32 + 0.68 * clamp(nz * 0.72 + (-v) * 0.32 + 0.12, 0.0, 1.0);
        c *= shade * (0.82 + 0.38 * w2);
        float ridge = exp(-pow((v - 0.18 - (w1 - 0.5) * 0.5) * 4.5, 2.0));
        c += mix(colD, colB * 1.15, 1.0 - goldMask) * ridge * 0.10;
        return c;
    }
`;

const BACKDROP_VERT = /* glsl */`
    varying vec2 vUv;
    void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
    }
`;

const BACKDROP_FRAG = /* glsl */`
    precision highp float;
    varying vec2 vUv;
    uniform float uTime;
    uniform float uAspect;
    uniform float uIntensity;
    uniform float uBokeh;
    uniform float uBeat;
    uniform int   uMode;
    uniform int   uPrevMode;
    uniform float uMorph;
    uniform vec2  uPointer;
    uniform vec3  uColA;
    uniform vec3    uColB;
    uniform vec3  uColC;
    uniform vec3  uColD;

    ${SHARED_GLSL}

    float thinLine(float x, float width) {
        float aa = fwidth(x) * 1.2 + 1e-4;
        return 1.0 - smoothstep(width, width + aa, abs(x));
    }

    struct KoiHit {
        float s;
        float lat;
        float along;
        float dist;
        float width;
        vec2  tg;
    };

    KoiHit KoiClosest(vec2 p, float t) {
        float bestD = 1e5;
        int bestI = 0;
        for (int i = 0; i <= 20; i++) {
            vec2 c = KoiSpine(float(i) / 20.0, t, uPointer);
            float d = dot(p - c, p - c);
            if (d < bestD) { bestD = d; bestI = i; }
        }
        KoiHit h;
        h.dist = 1e5; h.s = 0.5; h.lat = 0.0; h.along = 0.0; h.width = 0.1; h.tg = vec2(1.0, 0.0);
        int lo = max(0, bestI - 1);
        int hi = min(19, bestI);
        for (int j = lo; j <= hi; j++) {
            float sj = float(j) / 20.0;
            vec2 a = KoiSpine(sj, t, uPointer);
            vec2 b = KoiSpine((sj + 0.05), t, uPointer);
            vec2 ab = b - a;
            float u = clamp(dot(p - a, ab) / max(dot(ab, ab), 1e-6), 0.0, 1.0);
            vec2 c = a + ab * u;
            vec2 rel = p - c;
            float d = length(rel);
            if (d < h.dist) {
                vec2 tg = normalize(ab);
                h.dist = d;
                h.s = sj + u * 0.05;
                h.tg = tg;
                h.lat = dot(rel, vec2(-tg.y, tg.x));
                // Non-zero only past terminal spine ends -> true rounded snout / tail caps
                h.along = (j == 0 && u <= 0.0) || (j == 19 && u >= 1.0) ? dot(rel, tg) : 0.0;
            }
        }
        h.width = KoiWidth(h.s, t);
        return h;
    }

    vec3 ShadeKoi(vec2 p, float t) {
        vec3 col = vec3(0.010, 0.016, 0.030);
        col += vec3(0.025, 0.038, 0.070) * exp(-dot(p - vec2(-0.35, 0.02), p - vec2(-0.35, 0.02)) * 1.1);

        KoiHit h = KoiClosest(p, t);
        float v = h.lat / max(h.width, 0.02);
        float av = abs(v);
        float notch = KoiTailNotch(h.s, v);
        float surfD = length(vec2(h.along, max(0.0, abs(h.lat) - h.width)));
        float tailRipple = (h.s < 0.03 ? (0.014 * sin(v * 9.0 + t * 1.4) + 0.010 * sin(v * 19.0 - t * 1.1)) : 0.0);
        float endFade = exp(-max(0.0, abs(h.along) + tailRipple) * 22.0);
        float bodyMask = (1.0 - smoothstep(0.86, 1.03, av)) * (1.0 - notch) * endFade;

        // Rounded, marbled particle-silk torso
        vec3 silkCol = KoiPalette(h.s, clamp(v, -1.4, 1.4), t, uColA, uColB, uColC, uColD);
        float grain = 0.80 + 0.20 * hash21(floor(p * 460.0));
        col += silkCol * bodyMask * 0.22 * grain;

        // Longitudinal scale-silk filaments following torso curvature & fin rays
        float curveWarp = fbm(vec2(h.s * 3.4 - t * 0.08, v * 1.3));
        float phase = v * (h.s < 0.24 ? 30.0 : 22.0) + curveWarp * 5.0 - t * 0.40 + sin(h.s * 8.0 - t * 0.7) * 0.6;
        float th1 = pow(0.5 + 0.5 * sin(phase), 24.0);
        float th2 = pow(0.5 + 0.5 * sin(phase * 0.53 + 1.9), 30.0);
        float thEnv = smoothstep(1.04, 0.70, av) * (1.0 - notch) * endFade;
        col += mix(silkCol, vec3(1.0, 0.94, 0.85), 0.14) * (th1 * 0.54 + th2 * 0.30) * thEnv;

        // Dorsal fin veil (v > 0, s in [0.30..0.74]) & paired pectoral fans (s ~ 0.72)
        float dorsalLen = 1.0 + 0.75 * exp(-pow((h.s - 0.50) / 0.16, 2.0)) + 0.12 * sin(h.s * 16.0 - t * 1.5);
        float dorsal = smoothstep(0.85, 1.02, v) * (1.0 - smoothstep(dorsalLen - 0.12, dorsalLen + 0.15, v))
                     * smoothstep(0.27, 0.36, h.s) * (1.0 - smoothstep(0.70, 0.79, h.s)) * endFade;
        float pectRow = sin(t * 1.4 + sign(v) * 0.9) * 0.18;
        float pectCenter = 0.73 - (av - 1.0) * (0.42 + pectRow);
        float pect = exp(-pow((h.s - pectCenter) / (0.055 + 0.03 * max(0.0, av - 1.0)), 2.0))
                   * smoothstep(0.88, 1.08, av) * (1.0 - smoothstep(1.85, 2.45, av)) * endFade;
        float finRays = pow(0.5 + 0.5 * sin(av * 34.0 + (h.s - pectCenter) * 38.0 - t * 1.1), 16.0);
        col += mix(uColB, uColC, 0.55) * dorsal * (0.05 + finRays * 0.26);
        col += mix(uColA, uColD, 0.45) * pect * (0.06 + finRays * 0.30);

        // Crisp silhouette rim (properly capped at snout & tail) + soft DOF halo
        float rim = exp(-surfD * 52.0) * smoothstep(1.12, 0.88, av) * (1.0 - notch) * endFade;
        col += mix(uColD, vec3(0.78, 0.90, 1.0), smoothstep(-0.3, 0.7, v)) * rim * 0.34;
        col += silkCol * exp(-surfD * 5.0) * 0.045 * endFade;

        // Paired lateral koi eyes + specular glints
        vec2 ec = KoiSpine(0.885, t, uPointer);
        vec2 etg = KoiTangent(0.885, t, uPointer);
        vec2 enm = vec2(-etg.y, etg.x);
        for (int side = -1; side <= 1; side += 2) {
            vec2 ep = ec + enm * (float(side) * KoiWidth(0.885, t) * 0.56);
            float ed = length(p - ep);
            col *= 1.0 - exp(-ed * ed * 2600.0) * 0.75;
            col += uColD * exp(-pow((ed - 0.014) * 220.0, 2.0)) * 0.45;
            col += vec3(0.9, 0.97, 1.0) * exp(-dot(p - ep - vec2(-0.004, 0.005), p - ep - vec2(-0.004, 0.005)) * 18000.0) * 0.8;
        }

        // Short koi barbels curling from snout corners
        vec2 sn = KoiSpine(0.985, t, uPointer);
        vec2 stg = KoiTangent(0.985, t, uPointer);
        vec2 snm = vec2(-stg.y, stg.x);
        for (int side = -1; side <= 1; side += 2) {
            vec2 b0 = sn + snm * float(side) * 0.035;
            vec2 rel = p - b0;
            float u = clamp(dot(rel, stg) / 0.065, 0.0, 1.0);
            vec2 curve = stg * (u * 0.065) + snm * float(side) * (0.012 * sin(u * PI) + u * 0.016);
            float bd = length(rel - curve);
            col += uColD * exp(-bd * bd * 6800.0) * sin(u * PI) * 0.28;
        }
        return col;
    }

    vec2 HaloCenter(vec2 ptr) {
        return vec2(-0.16 * uAspect + ptr.x * 0.03, -1.18 + ptr.y * 0.03);
    }

    vec3 ShadeHalo(vec2 p, float t) {
        vec3 col = vec3(0.060, 0.080, 0.090);
        vec2 q = p - HaloCenter(uPointer);
        float r = length(q);
        float a = atan(q.y, q.x);
        float arcEnv = smoothstep(-0.02, 0.28, a) * (1.0 - smoothstep(1.85, 2.35, a));
        col += vec3(0.045, 0.070, 0.080) * arcEnv * smoothstep(2.8, 0.4, r);

        for (int k = 0; k < 11; k++) {
            float fk = float(k);
            float rk = 0.38 + fk * 0.182 + 0.006 * sin(t * 0.32 + fk);
            float dr = r - rk;
            float focus = 1.0 - smoothstep(1.8, 6.0, abs(fk - 5.5));
            float pulse = 0.55 + 0.45 * sin(a * 2.2 - t * (0.30 + fk * 0.02) + fk * 1.7);
            float bright = mix(0.42, 1.0, pulse);

            if (mod(fk, 3.0) < 0.5) {
                // Soft wide optical light pipe (blurred with depth)
                float w = mix(0.042, 0.022, focus);
                float tube = exp(-dr * dr / (w * w));
                float core = exp(-dr * dr / (w * w * 0.20));
                col += (uColB * tube * 0.34 + uColA * core * 0.30) * bright * arcEnv;
            } else {
                // Bundle of many hair-thin parallel silver-cyan filaments
                float fw = mix(0.052, 0.034, focus);
                float env = exp(-dr * dr / (fw * fw));
                float c1 = dr * 118.0 + fk * 0.31;
                float c2 = dr * 236.0 + fk * 0.77;
                float s1 = thinLine(fract(c1) - 0.5, mix(0.16, 0.06, focus));
                float s2 = pow(0.5 + 0.5 * sin(c2 * TAU), 18.0);
                col += (uColB * env * 0.14 + uColA * (s1 * env * 0.72 + s2 * env * 0.26 * focus)) * bright * arcEnv;
            }
        }
        return col;
    }

    float CrestLip(float y, float t, vec2 ptr) {
        return 0.02 + 0.14 * sin(y * 2.4 + 0.6 + t * 0.16) + 0.22 * exp(-pow((y - 0.52) * 2.0, 2.0)) - 0.05 * y + ptr.x * 0.03;
    }

    vec3 ShadeCrest(vec2 p, float t) {
        vec3 col = vec3(0.004, 0.016, 0.068);
        float lip = CrestLip(p.y, t, uPointer);
        float d = lip - p.x; // > 0 inside wave (left of lip)
        float inside = smoothstep(-0.012, 0.02, d);

        vec2 warpP = p * vec2(1.3, 1.9) + vec2(t * 0.06, -t * 0.025);
        float w1 = fbm(warpP);
        float w2 = fbm(warpP * 1.7 + vec2(w1 * 1.8, 3.4));
        float pocket = exp(-max(d, 0.0) * 2.6) * inside;
        vec3 deep = mix(uColC * 0.25, uColA * 0.55, smoothstep(0.25, 0.85, w1));
        col += deep * inside * (0.25 + 0.55 * w2 + pocket * 0.45);

        // Combed horizontal fluid filaments feeding into the lip
        float combCoord = p.y * 92.0 + w1 * 14.0 + w2 * 9.0 + sin(d * 4.2 - t * 0.5) * 2.0;
        float comb = pow(0.5 + 0.5 * sin(combCoord), 16.0);
        float combFine = pow(0.5 + 0.5 * sin(combCoord * 2.03 + 1.3), 24.0);
        float combEnv = smoothstep(1.55, 0.06, d) * smoothstep(-0.02, 0.09, d) * (0.35 + 0.65 * w2);
        col += mix(uColA, uColB, smoothstep(0.4, 0.0, d)) * (comb * 0.55 + combFine * 0.28) * combEnv;

        // Curling ice-white lip + layered receding folds
        float lipCore = exp(-abs(d + 0.008 * sin(p.y * 18.0 + t)) * 95.0);
        float lipGlow = exp(-abs(d) * 16.0);
        float fold1 = exp(-abs(d + 0.055 + 0.022 * sin(p.y * 9.0 - t * 0.4 + w1 * 4.0)) * 52.0);
        float fold2 = exp(-abs(d + 0.14 + 0.04 * sin(p.y * 6.0 + w2 * 5.0)) * 26.0);
        col += uColD * lipCore * 0.95 + uColA * lipGlow * 0.26;
        col += uColB * fold1 * 0.32 + uColA * fold2 * 0.16;

        // Turbulent dark pocket just behind the curl
        float hollow = exp(-pow((d - 0.16) / 0.10, 2.0)) * smoothstep(0.4, 0.75, w2);
        col *= 1.0 - hollow * 0.45;
        return col;
    }

    vec2 BloomLocal(vec2 p, vec2 ptr) {
        vec2 c = vec2(-0.12 + ptr.x * 0.05, -0.24 + ptr.y * 0.04);
        return rot2(-0.13) * (p - c);
    }

    vec3 ShadeBloom(vec2 p, float t) {
        vec3 col = vec3(0.006, 0.028, 0.045);
        vec2 q = BloomLocal(p, uPointer);
        float r = length(q);
        float ang = atan(q.y, q.x);
        float breathe = 1.0 + 0.03 * sin(t * 0.9) + uBeat * 0.05;

        // Six translucent particle petals with cyan outer rims
        for (int k = 0; k < 6; k++) {
            float pk = float(k) / 6.0 * TAU + 0.22 + sin(t * 0.3 + float(k)) * 0.03;
            float da = ang - pk;
            da = atan(sin(da), cos(da));
            vec2 pr = rot2(-pk) * q;
            float reach = 0.55 + 0.85 * exp(-da * da * 7.5);
            float petal = smoothstep(reach, reach - 0.16, pr.x) * smoothstep(0.28, 0.45, r);
            float fold = 0.55 + 0.45 * sin(da * 22.0 + pr.x * 7.0 - t * 0.6);
            float rim = exp(-abs(pr.x - reach) * 42.0) * smoothstep(0.32, 0.5, r);
            float grain = 0.75 + 0.25 * vnoise(q * 65.0 + t * 0.4);
            vec3 pc = mix(uColA, uColB, smoothstep(0.45, 1.2, pr.x));
            float petalFall = 0.55 + 0.45 * exp(-max(0.0, pr.x - 0.45) * 1.6);
            col += pc * petal * (0.055 + 0.085 * fold) * grain * breathe * petalFall;
            col += uColB * rim * 0.32;
        }

        // Fountain threads rising from ring
        vec2 er = q / vec2(0.62, 0.25);
        float erLen = length(er);
        float ringGlow = exp(-abs(erLen - 1.0) * 34.0);
        float ringCore = exp(-abs(erLen - 1.0) * 130.0);
        col += uColA * ringGlow * 0.28 + uColC * ringCore * 0.75;

        // Beaded pearl ring (44 discrete pearls)
        float pearlA = fract(ang / TAU * 44.0 + 0.5) - 0.5;
        vec2 tangent = normalize(vec2(-0.62 * sin(ang), 0.25 * cos(ang)));
        float pearlDist = length(vec2((erLen - 1.0) * 0.44, pearlA / 44.0 * TAU * 0.44));
        col += uColC * exp(-pearlDist * pearlDist * 5200.0) * 0.95;

        // Dotted cyan-teal dome inside ring
        if (erLen < 1.0) {
            float h = sqrt(max(0.0, 1.0 - erLen * erLen));
            vec2 domeUv = q / vec2(0.62, 0.25 * (0.45 + 0.55 * h));
            vec2 grid = domeUv * 23.0;
            // Hexagonal bead lattice
            vec2 gv = vec2(grid.x + mod(floor(grid.y), 2.0) * 0.5, grid.y);
            vec2 cell = fract(gv) - 0.5;
            float bead = smoothstep(0.34, 0.16, length(cell));
            float shade = 0.35 + 0.65 * h + 0.2 * sin(t * 1.2 + grid.x * 0.4);
            vec3 domeBase = mix(uColD * 0.35, uColB * 0.8, h);
            col = mix(col, domeBase * 0.45, smoothstep(1.0, 0.94, erLen));
            col += mix(uColB, uColC, h * 0.6) * bead * shade * smoothstep(1.0, 0.96, erLen) * 0.75;
        }

        // Radial upward fiber-optic fountain lines
        float rayN = 110.0;
        float rayId = floor((ang + PI) / TAU * rayN);
        float rayF = fract((ang + PI) / TAU * rayN) - 0.5;
        float hRand = hash11(rayId * 7.13);
        float bend = (hRand - 0.5) * 0.9 + sin(t * 0.7 + hRand * 6.0) * 0.12;
        float up = max(0.0, q.y + 0.25 * erLen);
        float rayCurve = rayF + bend * up * up * 1.4;
        float rayLine = exp(-rayCurve * rayCurve * 900.0);
        float rayEnv = smoothstep(1.0, 1.12, erLen) * exp(-up * 1.7) * step(0.35, hRand) * smoothstep(-0.2, 0.25, sin(ang) + 0.35);
        col += mix(uColA, uColC, up) * rayLine * rayEnv * 0.35;
        return col;
    }

    vec3 ShadeVortex(vec2 p, float t) {
        vec3 col = vec3(0.014, 0.012, 0.018);
        vec2 c = vec2(-0.32 * uAspect * 0.6 + uPointer.x * 0.05, 0.02 + uPointer.y * 0.04);
        vec2 q = p - c;
        float r = length(q) + 0.02;
        float a = atan(q.y, q.x);
        float lr = log(r + 0.06);
        float spiral = a * 3.0 - lr * 8.5 + t * 0.75;
        float lanes = pow(0.5 + 0.5 * sin(spiral * 6.0 + fbm(q * 3.0) * 4.0), 18.0);
        float arms = pow(0.5 + 0.5 * sin(spiral), 3.0);
        float env = exp(-r * 0.85) * smoothstep(0.03, 0.16, r);
        col += mix(uColA, uColB, lanes) * arms * env * 0.22;
        col += mix(uColA, uColD, r) * lanes * env * 0.55;
        col += uColC * pow(0.5 + 0.5 * sin(spiral * 6.0 + 2.0), 40.0) * env * 0.28;
        col += uColB * exp(-r * 7.5) * 0.35;
        return col;
    }

    vec3 ShadeAurora(vec2 p, float t) {
        vec3 col = vec3(0.010, 0.016, 0.034);
        for (int k = 0; k < 4; k++) {
            float fk = float(k);
            float x = p.x + fk * 0.35 + uPointer.x * (0.03 + fk * 0.015);
            float fold = fbm(vec2(x * 1.1 - t * (0.06 + fk * 0.015), fk * 3.7));
            float baseY = 0.52 - fk * 0.16 + 0.24 * sin(x * 1.3 + t * 0.22 + fk * 1.4) + (fold - 0.5) * 0.35;
            float below = baseY - p.y;
            if (below > 0.0) {
                float env = exp(-below * (2.4 + fk * 0.4)) * smoothstep(0.0, 0.08, below);
                float rays = pow(0.5 + 0.5 * sin(x * (38.0 + fk * 9.0) + fold * 12.0 - t * 0.4), 14.0);
                vec3 cc = mix(uColA, uColB, clamp(below * 1.6 + fold * 0.4, 0.0, 1.0));
                cc = mix(cc, uColC, exp(-below * 9.0) * 0.5);
                col += cc * env * (0.10 + rays * 0.42) * (1.0 - fk * 0.14);
            }
        }
        return col;
    }

    vec3 ShadeTide(vec2 p, float t) {
        vec3 col = vec3(0.012, 0.012, 0.026);
        float x = p.x + uPointer.x * 0.05;
        float w = fbm(vec2(x * 1.4 - t * 0.1, t * 0.05));
        for (int s = 0; s < 2; s++) {
            float sg = s == 0 ? 1.0 : -1.0;
            float cy = 0.30 * sin(x * 1.9 - t * 0.65) * sg + (w - 0.5) * 0.18 + uPointer.y * 0.04;
            float dy = p.y - cy;
            float env = exp(-dy * dy * 18.0);
            float silk = pow(0.5 + 0.5 * sin(dy * 64.0 + w * 10.0 + x * 3.0 - t * sg), 18.0);
            float rim = exp(-abs(abs(dy) - 0.19) * 45.0);
            vec3 cc = s == 0 ? mix(uColA, uColC, w) : mix(uColB, uColD, w);
            col += cc * (env * 0.10 + silk * env * 0.42 + rim * 0.18);
        }
        return col;
    }

    vec3 ShadeMonsoon(vec2 p, float t) {
        vec3 col = vec3(0.018, 0.026, 0.038);
        vec2 q = rot2(0.62) * (p + uPointer * 0.03);
        float lane = q.x * 22.0 + fbm(q * vec2(2.0, 0.6) + vec2(0.0, t * 0.08)) * 6.0;
        float id = floor(lane);
        float f = fract(lane) - 0.5;
        float h = hash11(id * 3.71);
        float pulse = pow(0.5 + 0.5 * sin(q.y * 3.0 + t * (0.8 + h) + h * 12.0), 6.0);
        float line = exp(-f * f * mix(60.0, 700.0, step(0.4, h)));
        col += mix(uColB, uColA, h) * line * (0.05 + pulse * 0.38) * (0.4 + 0.6 * h);
        return col;
    }

    vec3 ShadeReef(vec2 p, float t) {
        vec3 col = vec3(0.010, 0.020, 0.030);
        vec2 q = p - vec2(-0.2 + uPointer.x * 0.04, uPointer.y * 0.04);
        vec2 v1 = vec2(-0.55 + sin(t * 0.23) * 0.15, 0.12 + cos(t * 0.19) * 0.12);
        vec2 v2 = vec2(0.35 + cos(t * 0.17) * 0.18, -0.18 + sin(t * 0.21) * 0.14);
        vec2 d1 = q - v1, d2 = q - v2;
        float r1 = length(d1) + 0.08, r2 = length(d2) + 0.08;
        float field = sin(atan(d1.y, d1.x) * 3.0 - log(r1) * 6.0 + t * 0.5) * 0.6
                    + sin(atan(d2.y, d2.x) * 2.0 + log(r2) * 7.0 - t * 0.4) * 0.4;
        float fil = pow(0.5 + 0.5 * sin(field * 14.0 + fbm(q * 3.2 + t * 0.05) * 7.0), 20.0);
        float hue = 0.5 + 0.5 * sin(field * 2.0 + q.x * 1.2);
        vec3 cc = mix(mix(uColA, uColB, hue), mix(uColC, uColD, hue), smoothstep(-0.3, 0.6, q.y + field * 0.3));
        col += cc * fil * 0.42 * exp(-length(q) * 0.45);
        col += cc * 0.04 * exp(-min(r1, r2) * 2.5);
        return col;
    }

    vec3 ShadePulse(vec2 p, float t) {
        vec3 col = vec3(0.012, 0.014, 0.022);
        vec2 c = vec2(-0.38 + uPointer.x * 0.04, -0.02 + uPointer.y * 0.04);
        vec2 q = p - c;
        float r = length(q);
        float a = atan(q.y, q.x);
        float wave = sin(a * 3.0 + t * 0.8) * 0.025 + sin(a * 7.0 - t * 1.3) * 0.012;
        for (int k = 0; k < 7; k++) {
            float fk = float(k);
            float rk = 0.18 + fk * 0.14 + mod(t * 0.06 + uBeat * 0.03, 0.14) + wave * (1.0 + fk * 0.25);
            float dr = r - rk;
            float ring = exp(-dr * dr * 2400.0);
            float beads = pow(0.5 + 0.5 * sin(dr * 180.0 + a * 4.0), 16.0) * exp(-dr * dr * 180.0);
            float fade = (1.0 - fk / 7.5) * (0.7 + uBeat * 0.5);
            col += mix(uColA, uColB, fk / 7.0) * (ring * 0.35 + beads * 0.18) * fade;
        }
        // Spectrum fan on right half
        float barX = (p.x - 0.25) * 18.0;
        float bid = floor(barX);
        float bh = 0.12 + 0.42 * abs(sin(bid * 0.7 + t * 2.2)) * (0.65 + uBeat * 0.6);
        float bar = exp(-pow((fract(barX) - 0.5) * 3.2, 2.0)) * smoothstep(bh + 0.02, bh - 0.02, abs(p.y + 0.15)) * step(0.25, p.x) * step(p.x, 1.55);
        float barDots = pow(0.5 + 0.5 * sin((p.y + 0.15) * 95.0 - t * 3.0), 8.0);
        col += mix(uColA, uColC, clamp((p.x - 0.25) / 1.3, 0.0, 1.0)) * bar * (0.16 + barDots * 0.22);
        return col;
    }

    vec3 ShadeScene(int mode, vec2 p, float t) {
        if (mode == 1) return ShadeKoi(p, t);
        if (mode == 2) return ShadeHalo(p, t);
        if (mode == 3) return ShadeCrest(p, t);
        if (mode == 4) return ShadeBloom(p, t);
        if (mode == 5) return ShadeVortex(p, t);
        if (mode == 6) return ShadeAurora(p, t);
        if (mode == 7) return ShadeTide(p, t);
        if (mode == 8) return ShadeMonsoon(p, t);
        if (mode == 9) return ShadeReef(p, t);
        if (mode == 10) return ShadePulse(p, t);
        return vec3(0.02, 0.026, 0.036);
    }

    void main() {
        vec2 p = (vUv - 0.5) * vec2(2.0 * uAspect, 2.0);
        vec3 col = ShadeScene(uMode, p, uTime);
        if (uMorph < 0.999 && uPrevMode != uMode && uPrevMode > 0) {
            float m = uMorph * uMorph * (3.0 - 2.0 * uMorph);
            vec3 prev = ShadeScene(uPrevMode, p, uTime);
            col = mix(prev * (1.0 - m * 0.35), col, m);
        }
        // Gentle vignette preserves UI contrast while keeping central particle art luminous
        vec2 vq = vUv - 0.5;
        float vig = 1.0 - dot(vq, vq) * 0.75;
        col *= vig * uIntensity;
        // Filmic shoulder keeps ice-white cores crisp without harsh clipping
        col = 1.0 - exp(-col * 1.35);
        // Subtle dither against dark-gradient banding
        col += (hash21(gl_FragCoord.xy + fract(uTime) * 17.0) - 0.5) / 255.0;
        gl_FragColor = vec4(max(col, 0.0), 1.0);
    }
`;

const PARTICLE_VERT = /* glsl */`
    precision highp float;
    attribute vec4 aSeed;
    attribute float aIndex;
    uniform float uTime;
    uniform float uAspect;
    uniform float uIntensity;
    uniform float uBokeh;
    uniform float uBeat;
    uniform float uBufferHeight;
    uniform float uMinPointPx;
    uniform int   uMode;
    uniform int   uPrevMode;
    uniform float uMorph;
    uniform vec2  uPointer;
    uniform vec3  uColA;
    uniform vec3  uColB;
    uniform vec3  uColC;
    uniform vec3  uColD;

    varying vec3  vColor;
    varying float vAlpha;
    varying vec2  vDir;
    varying float vStretch;
    varying float vOrb;

    ${SHARED_GLSL}

    struct ParticleSample {
        vec2  pos;
        vec2  dir;
        vec3  col;
        float sizePx;
        float alpha;
        float stretch;
        float orb;
    };

    float CrestLipV(float y, float t, vec2 ptr) {
        return 0.02 + 0.14 * sin(y * 2.4 + 0.6 + t * 0.16) + 0.22 * exp(-pow((y - 0.52) * 2.0, 2.0)) - 0.05 * y + ptr.x * 0.03;
    }

    ParticleSample EvalParticle(int mode, vec4 sd, float idx, float t) {
        ParticleSample o;
        o.pos = vec2(0.0); o.dir = vec2(1.0, 0.0); o.col = uColA;
        o.sizePx = 2.0; o.alpha = 0.5; o.stretch = 1.0; o.orb = 0.0;
        float kind = sd.w;

        if (mode == 1) {
            // ── Silk Koi: torso scale grain, billowing fin rays & DOF sparkles ──
            if (kind < 0.74) {
                float s = fract(sd.x + t * 0.012 * (0.45 + sd.z));
                // Area-weighted lateral distribution keeps plump torso dense & fin tips frayed
                float v = (sd.y * 2.0 - 1.0);
                float w = KoiWidth(s, t);
                float notch = KoiTailNotch(s, v);
                vec2 c = KoiSpine(s, t, uPointer);
                vec2 tg = KoiTangent(s, t, uPointer);
                vec2 nm = vec2(-tg.y, tg.x);
                vec2 fray = curl2(vec2(s * 3.0 + idx * 0.011, v * 1.8 + t * 0.14)) * (0.010 + 0.050 * pow(abs(v), 3.0));
                vec2 pos = c + nm * (v * w) + fray;
                float depth = sin(s * 7.5 + v * 2.2 + t * 0.35);
                float inFocus = 1.0 - smoothstep(0.30, 0.95, abs(depth - 0.1));
                o.pos = pos;
                o.dir = normalize(tg + nm * v * 0.18);
                o.col = KoiPalette(s, v, t, uColA, uColB, uColC, uColD);
                o.sizePx = mix(3.4, 1.5, inFocus) * (0.75 + 0.55 * hash11(idx));
                float sCut = 0.004 + 0.034 * hash11(floor((v + 1.0) * 9.0) + 3.1);
                o.alpha = mix(0.20, 0.85, inFocus) * (1.0 - notch) * smoothstep(sCut, sCut + 0.03, s) * (1.0 - smoothstep(0.94, 0.995, s));
                o.stretch = mix(1.2, 2.8, step(0.62, sd.z));
            } else if (kind < 0.92) {
                // Butterfly tail lobes, dorsal veil & rowing pectoral fan filaments
                float u = fract(sd.x + t * 0.05 * (0.55 + sd.z * 0.6));
                float group = floor(sd.y * 3.0); // 0 tail, 1 dorsal, 2 pectoral
                float ray = fract(sd.y * 3.0);
                float s0, v0, s;
                if (group < 0.5) {
                    s = u * 0.25;
                    float lobeSign = ray > 0.5 ? 1.0 : -1.0;
                    v0 = lobeSign * mix(0.18, 1.15, fract(ray * 2.0)) + sin(u * 7.0 - t * 1.7 + ray * 6.0) * 0.16 * (1.0 - u);
                } else if (group < 1.5) {
                    s = mix(0.72, 0.32, u);
                    v0 = 0.92 + u * (0.75 + 0.2 * sin(u * 9.0 - t * 1.5)) * (0.5 + ray * 0.7);
                } else {
                    float side = ray > 0.5 ? 1.0 : -1.0;
                    s = 0.74 - u * (0.22 + 0.06 * sin(t * 1.4 + side));
                    v0 = side * (0.92 + u * (0.95 + 0.25 * sin(u * 6.0 - t * 1.3)));
                }
                vec2 c = KoiSpine(s, t, uPointer);
                vec2 tg = KoiTangent(s, t, uPointer);
                vec2 nm = vec2(-tg.y, tg.x);
                o.pos = c + nm * v0 * KoiWidth(max(s, 0.08), t) - tg * u * (group < 0.5 ? 0.10 : 0.05);
                o.dir = normalize(-tg * 0.75 + nm * sign(v0) * 0.45);
                o.col = group < 0.5 ? mix(uColA, mix(uColB, uColC, 0.5), smoothstep(-0.5, 0.7, v0))
                       : group < 1.5 ? mix(uColB, uColC, ray) : mix(uColA, uColD, ray);
                o.sizePx = 2.2;
                o.alpha = sin(u * PI) * 0.65;
                o.stretch = 3.6;
            } else {
                float u = fract(sd.x + t * 0.02 * (sd.z + 0.3));
                vec2 c = KoiSpine(sd.y, t, uPointer);
                float ang = sd.z * TAU + t * 0.15;
                float rad = 0.26 + hash11(idx * 1.7) * 0.48;
                o.pos = c + vec2(cos(ang) * rad * 1.3, sin(ang) * rad * 0.85);
                o.dir = vec2(cos(ang), sin(ang));
                o.col = mix(uColD, uColB, step(0.5, sd.z));
                float big = step(0.965, kind) * uBokeh;
                o.orb = big;
                o.sizePx = mix(1.8, 18.0 + 20.0 * sd.y, big);
                o.alpha = mix(sin(u * PI) * 0.6, 0.11, big);
            }
        } else if (mode == 2) {
            // ── Fiber Halo: sliding photon beads & scattered lens bokeh ──
            vec2 c = vec2(-0.16 * uAspect + uPointer.x * 0.03, -1.18 + uPointer.y * 0.03);
            float arc = floor(sd.x * 11.0);
            float isPipe = 1.0 - step(0.5, mod(arc, 3.0));
            float rk = 0.38 + arc * 0.182 + 0.006 * sin(t * 0.32 + arc) + (sd.z - 0.5) * (isPipe > 0.5 ? 0.045 : 0.05);
            float speed = 0.016 + 0.024 * hash11(arc * 5.3 + idx * 0.001);
            float a = mix(-0.01, 2.28, fract(sd.y + t * speed));
            vec2 radial = vec2(cos(a), sin(a));
            o.pos = c + radial * rk;
            o.dir = vec2(-radial.y, radial.x);
            float env = smoothstep(0.0, 0.26, a) * (1.0 - smoothstep(1.85, 2.28, a));
            float focus = 1.0 - smoothstep(1.8, 6.0, abs(arc - 5.5));
            float orbGate = step(0.88, kind) * step(0.35, hash11(floor(sd.y * 9.0) + arc * 13.0));
            float orb = orbGate * uBokeh;
            o.orb = orb;
            o.col = mix(uColB, mix(uColA, uColC, focus), 0.35 + 0.65 * hash11(idx));
            float orbSize = 6.0 + 34.0 * pow(sd.z, 2.0);
            o.sizePx = mix(mix(2.5, 1.5, focus) * (0.8 + sd.z * 0.8), orbSize * mix(1.2, 0.8, focus), orb);
            o.alpha = mix(mix(0.22, 0.82, focus), mix(0.10, 0.26, sd.y), orb) * env;
            o.stretch = mix(2.6, 1.0, orb);
        } else if (mode == 3) {
            // ── Abyssal Crest: combed streams, crest spray & pocket glitter ──
            float y0 = (sd.y * 2.0 - 1.0) * 1.04;
            if (kind < 0.70) {
                float u = fract(sd.x + t * (0.06 + 0.07 * sd.z));
                float d = mix(1.75, 0.005, pow(u, 0.85));
                float yy = y0 + sin(d * 3.4 - t * 0.6 + sd.z * TAU) * 0.045 * d + curl2(vec2(d * 2.0, y0 * 3.0 + t * 0.1)).y * 0.03 * d;
                float lip = CrestLipV(yy, t, uPointer);
                o.pos = vec2(lip - d, yy);
                o.dir = normalize(vec2(1.0, cos(d * 3.4 - t * 0.6 + sd.z * TAU) * 0.12));
                o.col = mix(uColA, uColB, smoothstep(0.5, 0.02, d));
                o.sizePx = 1.6 + sd.z * 1.2;
                o.alpha = smoothstep(0.0, 0.15, u) * (0.35 + 0.45 * smoothstep(1.4, 0.05, d));
                o.stretch = 3.0 + 3.5 * (1.0 - u);
            } else if (kind < 0.92) {
                float u = fract(sd.x + t * (0.12 + 0.1 * sd.z));
                float yy = mix(-0.85, 0.95, sd.y);
                float lip = CrestLipV(yy, t, uPointer);
                float spray = step(0.80, kind);
                float d = mix(0.22 * sd.z, -0.10 * sd.z, spray) + sin(u * PI) * (spray > 0.5 ? -0.06 : 0.08);
                o.pos = vec2(lip - d, yy + sin(u * TAU + idx) * 0.05 * u);
                o.dir = vec2(1.0, 0.3 * sin(idx));
                o.col = mix(uColB, uColD, step(0.86, kind));
                o.sizePx = 1.4 + 1.8 * hash11(idx * 2.3);
                o.alpha = sin(u * PI) * 0.85;
                o.stretch = 1.2;
            } else {
                float yy = mix(-0.8, 0.85, sd.y);
                float lip = CrestLipV(yy, t, uPointer);
                o.pos = vec2(lip - 0.1 - sd.z * 0.45 + sin(t * 0.3 + idx) * 0.04, yy);
                o.col = uColA;
                o.orb = uBokeh;
                o.sizePx = 16.0 + 26.0 * sd.z;
                o.alpha = 0.10 + 0.08 * sin(t + idx);
            }
        } else if (mode == 4) {
            // ── Emerald Bloom: ring fountains, petal grain & spore bokeh ──
            vec2 c = vec2(-0.12 + uPointer.x * 0.05, -0.24 + uPointer.y * 0.04);
            if (kind < 0.66) {
                float u = fract(sd.x + t * (0.10 + 0.12 * sd.z));
                float a = sd.y * TAU;
                vec2 ringP = vec2(cos(a) * 0.62, sin(a) * 0.25);
                float bend = (hash11(floor(sd.y * 90.0)) - 0.5) * 0.85 + sin(t * 0.6 + sd.y * 9.0) * 0.15;
                float up = max(0.15, sin(a) * 0.5 + 0.55);
                vec2 local = ringP + vec2(cos(a) * u * 0.35 + bend * u * u * 0.55, u * up * (0.55 + 0.45 * hash11(idx)));
                local += curl2(local * 2.5 + t * 0.15) * 0.03 * u;
                o.pos = c + rot2(0.13) * local;
                o.dir = normalize(vec2(bend * u + cos(a) * 0.3, up));
                o.col = mix(uColA, mix(uColC, uColB, u * 0.6), u);
                o.sizePx = mix(2.8, 1.5, u);
                o.alpha = sin(u * PI) * 0.75;
                o.stretch = 2.8;
            } else if (kind < 0.90) {
                float pk = floor(sd.y * 6.0) / 6.0 * TAU + 0.22;
                float u = fract(sd.x + t * 0.025 * (sd.z + 0.4));
                float da = (hash11(idx) - 0.5) * 0.72;
                float reach = 0.45 + u * 0.85;
                vec2 local = rot2(pk + da) * vec2(reach, sin(u * 5.0 - t + da * 8.0) * 0.05);
                o.pos = c + rot2(0.13) * local;
                o.dir = vec2(cos(pk + da), sin(pk + da));
                o.col = mix(uColA, uColB, smoothstep(0.5, 1.2, reach));
                o.sizePx = 1.7;
                o.alpha = sin(u * PI) * 0.45;
                o.stretch = 2.0;
            } else {
                float a = sd.y * TAU + t * 0.08;
                float rad = 0.35 + sd.z * 0.95;
                o.pos = c + vec2(cos(a) * rad, sin(a) * rad * 0.75 + sin(t * 0.5 + idx) * 0.06);
                o.col = mix(uColA, uColB, sd.z);
                o.orb = step(0.93, kind) * uBokeh;
                o.sizePx = mix(2.2, 14.0 + 20.0 * sd.x, o.orb);
                o.alpha = mix(0.45, 0.16, o.orb);
            }
        } else if (mode == 5) {
            vec2 c = vec2(-0.32 * uAspect * 0.6 + uPointer.x * 0.05, 0.02 + uPointer.y * 0.04);
            float u = fract(sd.x + t * (0.025 + 0.03 * sd.z));
            float r = mix(1.35, 0.05, pow(u, 0.8));
            float arm = floor(sd.y * 3.0);
            float a = arm * (TAU / 3.0) + log(r + 0.06) * (8.5 / 3.0) - t * 0.25 + (sd.z - 0.5) * 0.35;
            vec2 rad = vec2(cos(a), sin(a));
            vec2 vbase = c + rad * r;
            o.pos = vbase + curl2(vbase * 2.0 + t * 0.1) * 0.02;
            o.dir = normalize(vec2(-rad.y, rad.x) * 1.2 - rad * 0.45);
            o.col = mix(mix(uColB, uColA, smoothstep(0.1, 0.7, r)), uColC, step(0.93, kind));
            o.orb = step(0.95, kind) * uBokeh;
            o.sizePx = mix(1.6 + sd.z * 1.6, 20.0 + 18.0 * sd.y, o.orb);
            o.alpha = mix(sin(u * PI) * 0.75, 0.14, o.orb);
            o.stretch = mix(3.2, 1.0, o.orb);
        } else if (mode == 6) {
            float layer = floor(sd.w * 4.0);
            float x = mix(-uAspect, uAspect, sd.x) + layer * 0.35 + uPointer.x * (0.03 + layer * 0.015);
            float fold = fbm(vec2(x * 1.1 - t * (0.06 + layer * 0.015), layer * 3.7));
            float baseY = 0.52 - layer * 0.16 + 0.24 * sin(x * 1.3 + t * 0.22 + layer * 1.4) + (fold - 0.5) * 0.35;
            float u = fract(sd.y + t * (0.04 + 0.05 * sd.z));
            float below = u * 0.95;
            o.pos = vec2(x + sin(u * 4.0 + t + idx) * 0.02, baseY - below);
            o.dir = vec2(0.1 * sin(x * 2.0), -1.0);
            o.col = mix(uColC, mix(uColA, uColB, u), smoothstep(0.0, 0.3, u));
            o.orb = step(0.93, kind) * uBokeh;
            o.sizePx = mix(1.8, 18.0 + 16.0 * sd.z, o.orb);
            o.alpha = mix(sin(u * PI) * 0.65 * (1.0 - layer * 0.15), 0.10, o.orb);
            o.stretch = mix(3.0, 1.0, o.orb);
        } else if (mode == 7) {
            float sg = sd.z > 0.5 ? 1.0 : -1.0;
            float u = fract(sd.x + t * 0.03 * (0.5 + sd.y));
            float x = mix(-uAspect * 1.05, uAspect * 1.05, u) + uPointer.x * 0.05;
            float w = fbm(vec2(x * 1.4 - t * 0.1, t * 0.05));
            float cy = 0.30 * sin(x * 1.9 - t * 0.65) * sg + (w - 0.5) * 0.18 + uPointer.y * 0.04;
            float lat = (sd.y * 2.0 - 1.0) * 0.22 + curl2(vec2(x * 2.0, sd.y * 3.0 + t * 0.2)).y * 0.04 * abs(sd.y * 2.0 - 1.0);
            o.pos = vec2(x, cy + lat);
            o.dir = normalize(vec2(1.0, 0.57 * cos(x * 1.9 - t * 0.65) * sg));
            o.col = sg > 0.0 ? mix(uColA, uColD, w) : mix(uColB, uColC, w);
            o.orb = step(0.95, kind) * uBokeh;
            o.sizePx = mix(1.8, 22.0 + 16.0 * sd.x, o.orb);
            o.alpha = mix(sin(u * PI) * 0.7, 0.14, o.orb);
            o.stretch = mix(3.2, 1.0, o.orb);
        } else if (mode == 8) {
            vec2 q = vec2(mix(-2.2, 2.2, sd.x), mix(-1.6, 1.6, fract(sd.y + t * (0.08 + 0.12 * sd.z))));
            o.pos = rot2(-0.62) * q - uPointer * 0.03;
            o.dir = rot2(-0.62) * vec2(0.0, -1.0);
            o.col = mix(uColB, uColA, hash11(floor(sd.x * 40.0)));
            o.orb = step(0.84, kind) * uBokeh;
            o.sizePx = mix(1.7 + sd.z * 1.2, 14.0 + 32.0 * sd.z, o.orb);
            o.alpha = mix(0.55, 0.15 + 0.10 * sd.y, o.orb);
            o.stretch = mix(4.2, 1.0, o.orb);
        } else if (mode == 9) {
            float u = fract(sd.x + t * (0.02 + 0.03 * sd.z));
            float which = step(0.5, sd.y);
            vec2 v1 = vec2(-0.55 + sin(t * 0.23) * 0.15 - 0.2, 0.12 + cos(t * 0.19) * 0.12);
            vec2 v2 = vec2(0.35 + cos(t * 0.17) * 0.18 - 0.2, -0.18 + sin(t * 0.21) * 0.14);
            vec2 c = mix(v1, v2, which) + uPointer * 0.04;
            float r = mix(0.9, 0.08, u) * (0.6 + 0.5 * hash11(idx));
            float dirSign = which > 0.5 ? -1.0 : 1.0;
            float a = sd.y * TAU + dirSign * (t * 0.35 / (r + 0.25) - log(r) * 3.0);
            vec2 rad = vec2(cos(a), sin(a));
            o.pos = c + rad * r + curl2(vec2(u * 3.0, idx * 0.02) + t * 0.1) * 0.035;
            o.dir = vec2(-rad.y * dirSign, rad.x * dirSign);
            float hue = 0.5 + 0.5 * sin(a * 2.0 + r * 4.0);
            o.col = mix(mix(uColA, uColB, hue), mix(uColC, uColD, hue), which);
            o.orb = step(0.94, kind) * uBokeh;
            o.sizePx = mix(1.7 + sd.z, 18.0 + 20.0 * sd.x, o.orb);
            o.alpha = mix(sin(u * PI) * 0.7, 0.13, o.orb);
            o.stretch = mix(2.8, 1.0, o.orb);
        } else if (mode == 10) {
            vec2 c = vec2(-0.38 + uPointer.x * 0.04, -0.02 + uPointer.y * 0.04);
            float ring = floor(sd.x * 7.0);
            float u = fract(sd.y + t * (0.04 + 0.05 * sd.z));
            float a = sd.z * TAU + t * (0.12 + ring * 0.02) * (mod(ring, 2.0) > 0.5 ? -1.0 : 1.0);
            float wave = sin(a * 3.0 + t * 0.8) * 0.025 + sin(a * 7.0 - t * 1.3) * 0.012;
            float r = 0.18 + ring * 0.14 + mod(t * 0.06 + uBeat * 0.03, 0.14) + wave * (1.0 + ring * 0.25) + (u - 0.5) * 0.03;
            vec2 rad = vec2(cos(a), sin(a));
            o.pos = c + rad * r;
            o.dir = vec2(-rad.y, rad.x);
            o.col = mix(uColA, uColB, ring / 7.0);
            o.orb = step(0.93, kind) * uBokeh;
            o.sizePx = mix(1.7 + uBeat * 1.5, 18.0 + 20.0 * sd.x, o.orb);
            o.alpha = mix(sin(u * PI) * (0.65 + uBeat * 0.3) * (1.0 - ring / 8.0), 0.13, o.orb);
            o.stretch = mix(2.6, 1.0, o.orb);
        }
        return o;
    }

    void main() {
        ParticleSample s = EvalParticle(uMode, aSeed, aIndex, uTime);
        float alphaMul = 1.0;
        if (uMorph < 0.999 && uPrevMode != uMode && uPrevMode > 0) {
            float m = uMorph * uMorph * (3.0 - 2.0 * uMorph);
            ParticleSample sp = EvalParticle(uPrevMode, aSeed, aIndex, uTime);
            s.pos = mix(sp.pos, s.pos, m);
            s.dir = normalize(mix(sp.dir, s.dir, m) + vec2(1e-5));
            s.col = mix(sp.col, s.col, m);
            s.sizePx = mix(sp.sizePx, s.sizePx, m);
            s.stretch = mix(sp.stretch, s.stretch, m);
            s.orb = mix(sp.orb, s.orb, m);
            s.alpha = mix(sp.alpha * (1.0 - m * 0.4), s.alpha, m);
        }
        vColor = s.col;
        float scale = uBufferHeight / 720.0;
        float subPxGain = max(1.0, (uMinPointPx * uMinPointPx) / max(1.0, pow(s.sizePx * scale * 1.25, 2.0)));
        vAlpha = s.alpha * uIntensity * (s.orb > 0.5 ? 1.0 : min(subPxGain, 2.2));
        vDir = s.dir;
        vStretch = s.stretch;
        vOrb = s.orb;
        gl_PointSize = clamp(s.sizePx * scale * (s.orb > 0.5 ? 1.6 : 1.25), s.orb > 0.5 ? 1.0 : uMinPointPx, 110.0 * max(scale, 0.5));
        gl_Position = vec4(s.pos.x / uAspect, s.pos.y, 0.0, 1.0);
    }
`;

const PARTICLE_FRAG = /* glsl */`
    precision highp float;
    varying vec3  vColor;
    varying float vAlpha;
    varying vec2  vDir;
    varying float vStretch;
    varying float vOrb;

    void main() {
        vec2 uv = gl_PointCoord - 0.5;
        float a;
        if (vOrb > 0.5) {
            // Soft photographic lens bokeh disc with faint brighter rim
            float r = length(uv) * 2.0;
            if (r > 1.0) discard;
            float disc = 1.0 - smoothstep(0.72, 1.0, r);
            float rim = smoothstep(0.55, 0.92, r) * (1.0 - smoothstep(0.92, 1.0, r));
            a = (disc * 0.55 + rim * 0.35) * vAlpha * clamp(vOrb, 0.0, 1.0);
        } else {
            // Oriented anisotropic Gaussian -> silky comet filament along advection tangent
            vec2 d = normalize(vDir + vec2(1e-5));
            vec2 n = vec2(-d.y, d.x);
            float along = dot(uv, d) / max(vStretch, 1.0);
            float across = dot(uv, n);
            float g = exp(-(along * along * 18.0 + across * across * 24.0));
            float core = exp(-(along * along * 40.0 + across * across * 70.0));
            a = (g * 0.75 + core * 0.45) * vAlpha;
        }
        if (a < 0.004) discard;
        gl_FragColor = vec4(vColor * a, a);
    }
`;

export class XParticleWallpaperEngine {
    constructor(canvas, { maxParticlesGpu = 72000, maxParticlesSoftware = 15000 } = {}) {
        this.canvas = canvas;
        this.renderer = new THREE.WebGLRenderer({
            canvas, antialias: false, alpha: false, depth: false, stencil: false,
            powerPreference: "high-performance", preserveDrawingBuffer: false
        });
        this.renderer.autoClear = true;
        this.renderer.setClearColor(0x05070c, 1);

        let rendererName = "";
        try {
            const gl = this.renderer.getContext();
            const ext = gl.getExtension("WEBGL_debug_renderer_info");
            rendererName = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "";
        } catch { /* optional */ }
        this.software = /swiftshader|llvmpipe|software/i.test(rendererName);
        this.rendererName = rendererName || (this.software ? "Software WebGL2" : "GPU WebGL2");
        this.maxParticles = this.software ? maxParticlesSoftware : maxParticlesGpu;
        this.basePixelRatio = this.software ? 0.55 : Math.min(window.devicePixelRatio || 1, 1.0);

        this.prefs = { ...XParticleWallpaperDefaults };
        this.accentHex = "#ff7a1a";
        this.currentEntry = GetXParticleWallpaper(this.prefs.id);
        this.prevMode = 0;
        this.morph = 1;
        this.simTime = this.currentEntry.seedTime;
        this.pointer = new THREE.Vector2(0, 0);
        this.pointerGoal = new THREE.Vector2(0, 0);
        this.beat = 0;
        this.calmFactor = 1;
        this.renderAccumulator = 0;
        this.previewCache = new Map();
        this.previewTarget = null;
        this.needsClear = true;
        this.frameCostMs = 16;
        this.qualityScale = 1;

        this.scene = new THREE.Scene();
        this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

        this.uniforms = {
            uTime: { value: this.simTime },
            uAspect: { value: 16 / 9 },
            uIntensity: { value: this.prefs.intensity },
            uBokeh: { value: this.prefs.bokeh },
            uBeat: { value: 0 },
            uBufferHeight: { value: 720 },
            uMinPointPx: { value: 1.0 },
            uMode: { value: this.currentEntry.mode },
            uPrevMode: { value: 0 },
            uMorph: { value: 1 },
            uPointer: { value: this.pointer },
            uColA: { value: new THREE.Color() },
            uColB: { value: new THREE.Color() },
            uColC: { value: new THREE.Color() },
            uColD: { value: new THREE.Color() }
        };

        const quadGeo = new THREE.PlaneGeometry(2, 2);
        this.backdropMaterial = new THREE.ShaderMaterial({
            uniforms: this.uniforms,
            vertexShader: BACKDROP_VERT,
            fragmentShader: BACKDROP_FRAG,
            depthTest: false, depthWrite: false
        });
        const quad = new THREE.Mesh(quadGeo, this.backdropMaterial);
        quad.frustumCulled = false;
        quad.renderOrder = 0;
        this.scene.add(quad);

        const seeds = new Float32Array(this.maxParticles * 4);
        const indices = new Float32Array(this.maxParticles);
        const positions = new Float32Array(this.maxParticles * 3);
        // Deterministic PRNG so previews & full-screen share identical strand structure
        let s = 0x9e3779b9;
        const rand = () => {
            s ^= s << 13; s ^= s >>> 17; s ^= s << 5;
            return ((s >>> 0) % 1000003) / 1000003;
        };
        for (let i = 0; i < this.maxParticles; i++) {
            seeds[i * 4] = rand();
            seeds[i * 4 + 1] = rand();
            seeds[i * 4 + 2] = rand();
            seeds[i * 4 + 3] = rand();
            indices[i] = i;
        }
        this.particleGeometry = new THREE.BufferGeometry();
        this.particleGeometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
        this.particleGeometry.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 4));
        this.particleGeometry.setAttribute("aIndex", new THREE.BufferAttribute(indices, 1));
        this.particleMaterial = new THREE.ShaderMaterial({
            uniforms: this.uniforms,
            vertexShader: PARTICLE_VERT,
            fragmentShader: PARTICLE_FRAG,
            transparent: true,
            blending: THREE.AdditiveBlending,
            depthTest: false, depthWrite: false
        });
        this.particleCloud = new THREE.Points(this.particleGeometry, this.particleMaterial);
        this.particleCloud.frustumCulled = false;
        this.particleCloud.renderOrder = 1;
        this.scene.add(this.particleCloud);

        this.#applyPalette();
        this.#applyDensity();
        this.resize();
    }

    get activeParticleCount() {
        return this.currentEntry.mode === 0 ? 0 : this.particleGeometry.drawRange.count;
    }

    setPointer(nx, ny) {
        this.pointerGoal.set(Math.max(-1, Math.min(1, nx)), Math.max(-1, Math.min(1, ny)));
    }

    setAccent(hex) {
        this.accentHex = hex;
        if (this.prefs.accentSync || this.currentEntry.reactive) this.#applyPalette();
    }

    applyPreferences(next) {
        const prevId = this.currentEntry.id;
        this.prefs = { ...this.prefs, ...next };
        const entry = GetXParticleWallpaper(this.prefs.id);
        if (entry.id !== prevId) {
            this.prevMode = this.currentEntry.mode;
            this.currentEntry = entry;
            this.uniforms.uPrevMode.value = this.prevMode;
            this.uniforms.uMode.value = entry.mode;
            this.morph = this.prevMode > 0 && entry.mode > 0 ? 0 : 1;
            if (entry.mode === 0 || this.prevMode === 0) {
                this.simTime = entry.seedTime;
                this.uniforms.uTime.value = this.simTime;
            }
            this.needsClear = true;
        }
        this.#applyPalette();
        this.#applyDensity();
        this.uniforms.uIntensity.value = this.prefs.intensity;
        this.uniforms.uBokeh.value = this.prefs.bokeh;
    }

    #applyPalette() {
        const cols = this.currentEntry.colors;
        const u = this.uniforms;
        u.uColA.value.set(cols[0]);
        u.uColB.value.set(cols[1]);
        u.uColC.value.set(cols[2]);
        u.uColD.value.set(cols[3]);
        if (this.currentEntry.reactive) {
            const acc = new THREE.Color(this.accentHex);
            u.uColA.value.copy(acc);
            u.uColB.value.copy(acc).lerp(new THREE.Color("#fff2df"), 0.55);
        } else if (this.prefs.accentSync) {
            const acc = new THREE.Color(this.accentHex);
            u.uColA.value.lerp(acc, 0.45);
            u.uColC.value.lerp(acc.clone().lerp(new THREE.Color("#ffffff"), 0.35), 0.25);
        }
    }

    #applyDensity() {
        const count = Math.max(1000, Math.round(this.maxParticles * this.prefs.density * this.qualityScale));
        this.particleGeometry.setDrawRange(0, Math.min(this.maxParticles, count));
    }

    resize() {
        const w = Math.max(2, this.canvas.clientWidth || this.canvas.parentElement?.clientWidth || 1280);
        const h = Math.max(2, this.canvas.clientHeight || this.canvas.parentElement?.clientHeight || 720);
        const pr = Math.max(0.4, this.basePixelRatio * this.qualityScale);
        this.renderer.setPixelRatio(pr);
        this.renderer.setSize(w, h, false);
        this.uniforms.uAspect.value = w / h;
        this.uniforms.uBufferHeight.value = Math.round(h * pr);
        this.needsClear = true;
    }

    update(rawDt, { playing = false, driving = false, throttleFps = 60, boost = false } = {}) {
        if (document.hidden) return;
        const u = this.uniforms;
        const calmTarget = driving && this.prefs.calmDrive ? 0.35 : 1.0;
        this.calmFactor += (calmTarget - this.calmFactor) * Math.min(1, rawDt * 2.5);
        const dt = Math.min(rawDt, 0.25);
        this.simTime += dt * this.prefs.speed * this.calmFactor;
        u.uTime.value = this.simTime;

        if (this.morph < 1) {
            this.morph = Math.min(1, this.morph + dt * 1.35);
            u.uMorph.value = this.morph;
        }
        const pk = 1 - Math.exp(-dt * 3.0);
        this.pointer.lerp(this.pointerGoal, pk);
        const beatTarget = this.prefs.beatSync && playing ? 0.5 + 0.5 * Math.sin(this.simTime * 7.4) : 0.15;
        this.beat += (beatTarget - this.beat) * Math.min(1, dt * 8.0);
        u.uBeat.value = this.beat * this.beat;
        u.uIntensity.value = this.prefs.intensity * (boost ? 1.08 : 1.0) * (driving && this.prefs.calmDrive ? 0.72 : 1.0);

        if (this.currentEntry.mode === 0) {
            if (this.needsClear) {
                this.renderer.clear();
                this.needsClear = false;
            }
            return;
        }
        this.needsClear = true;
        this.renderAccumulator += rawDt;
        const minInterval = 1 / Math.max(10, throttleFps);
        if (this.renderAccumulator < minInterval - 0.0025) return;
        const stepCost = this.renderAccumulator;
        this.renderAccumulator = 0;

        const t0 = performance.now();
        this.renderer.render(this.scene, this.camera);
        const cost = performance.now() - t0;
        this.frameCostMs = this.frameCostMs * 0.9 + cost * 0.1;

        // Gentle adaptive density guard for integrated GPUs
        if (!this.software && stepCost > 0.04 && this.frameCostMs > 22 && this.qualityScale > 0.55) {
            this.qualityScale = Math.max(0.55, this.qualityScale - 0.1);
            this.#applyDensity();
            this.resize();
            this.frameCostMs = 16;
        }
    }

    /** One-shot GPU-rendered thumbnail (identical shaders/palette, cached per wallpaper + accent). */
    getPreviewDataUrl(id, { width = 448, height = 252 } = {}) {
        const entry = GetXParticleWallpaper(id);
        if (entry.mode === 0) return null;
        const cacheKey = `${id}|${this.prefs.accentSync || entry.reactive ? this.accentHex : "base"}`;
        if (this.previewCache.has(cacheKey)) return this.previewCache.get(cacheKey);

        if (!this.previewTarget || this.previewTarget.width !== width || this.previewTarget.height !== height) {
            this.previewTarget?.dispose();
            this.previewTarget = new THREE.WebGLRenderTarget(width, height, {
                depthBuffer: false, stencilBuffer: false,
                minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter
            });
        }
        const u = this.uniforms;
        const saved = {
            time: u.uTime.value, aspect: u.uAspect.value, intensity: u.uIntensity.value,
            bokeh: u.uBokeh.value, beat: u.uBeat.value, bufH: u.uBufferHeight.value, minPx: u.uMinPointPx.value,
            mode: u.uMode.value, prevMode: u.uPrevMode.value, morph: u.uMorph.value,
            px: this.pointer.x, py: this.pointer.y,
            a: u.uColA.value.clone(), b: u.uColB.value.clone(), c: u.uColC.value.clone(), d: u.uColD.value.clone()
        };
        u.uTime.value = entry.seedTime;
        u.uAspect.value = width / height;
        u.uIntensity.value = 1.22;
        u.uMinPointPx.value = 1.75;
        u.uBokeh.value = Math.max(0.85, this.prefs.bokeh);
        u.uBeat.value = entry.reactive ? 0.6 : 0.2;
        u.uBufferHeight.value = height;
        u.uMode.value = entry.mode;
        u.uPrevMode.value = entry.mode;
        u.uMorph.value = 1;
        this.pointer.set(0, 0);
        u.uColA.value.set(entry.colors[0]);
        u.uColB.value.set(entry.colors[1]);
        u.uColC.value.set(entry.colors[2]);
        u.uColD.value.set(entry.colors[3]);
        if (entry.reactive) {
            const acc = new THREE.Color(this.accentHex);
            u.uColA.value.copy(acc);
            u.uColB.value.copy(acc).lerp(new THREE.Color("#fff2df"), 0.55);
        } else if (this.prefs.accentSync) {
            const acc = new THREE.Color(this.accentHex);
            u.uColA.value.lerp(acc, 0.45);
            u.uColC.value.lerp(acc.clone().lerp(new THREE.Color("#ffffff"), 0.35), 0.25);
        }

        const prevTarget = this.renderer.getRenderTarget();
        this.renderer.setRenderTarget(this.previewTarget);
        this.renderer.render(this.scene, this.camera);
        const pixels = new Uint8Array(width * height * 4);
        this.renderer.readRenderTargetPixels(this.previewTarget, 0, 0, width, height, pixels);
        this.renderer.setRenderTarget(prevTarget);

        const out = document.createElement("canvas");
        out.width = width; out.height = height;
        const ctx = out.getContext("2d");
        const img = ctx.createImageData(width, height);
        const rowBytes = width * 4;
        for (let y = 0; y < height; y++) {
            const src = (height - 1 - y) * rowBytes;
            img.data.set(pixels.subarray(src, src + rowBytes), y * rowBytes);
        }
        ctx.putImageData(img, 0, 0);
        const url = out.toDataURL("image/jpeg", 0.88);
        this.previewCache.set(cacheKey, url);

        u.uTime.value = saved.time; u.uAspect.value = saved.aspect; u.uIntensity.value = saved.intensity;
        u.uBokeh.value = saved.bokeh; u.uBeat.value = saved.beat; u.uBufferHeight.value = saved.bufH; u.uMinPointPx.value = saved.minPx;
        u.uMode.value = saved.mode; u.uPrevMode.value = saved.prevMode; u.uMorph.value = saved.morph;
        this.pointer.set(saved.px, saved.py);
        u.uColA.value.copy(saved.a); u.uColB.value.copy(saved.b); u.uColC.value.copy(saved.c); u.uColD.value.copy(saved.d);
        this.needsClear = true;
        return url;
    }

    clearPreviewCache() {
        this.previewCache.clear();
    }

    dispose() {
        this.previewTarget?.dispose();
        this.particleGeometry.dispose();
        this.particleMaterial.dispose();
        this.backdropMaterial.dispose();
        this.renderer.dispose();
    }
}
