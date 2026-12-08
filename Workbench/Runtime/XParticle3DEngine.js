/*============================================================================================================================================
                                                XPARTICLE3DENGINE.JS
============================================================================================================================================*/
// 🧪 True-3D XParticles rapid-prototyping renderer (PerspectiveCamera world space):
//    • GPU-deformed translucent 3D membranes (volumetric koi torso/fins, hollow wave barrel, cupped petals, silk folds)
//    • GPU-deformed 3D polyline filaments (fiber bundles, fin rays, wave combs, fountains, attractor trajectories)
//    • Up to 260k GPU 3D particles with view-space circle-of-confusion DOF bokeh & oriented comet streaks
//    • 3D simplex-curl advection, vortex swirl, Aizawa strange-attractor DataTexture trajectories
//    • Custom half/quarter-res HDR veiling-glare chain + filmic tonemap (zero external addons)

import * as THREE from "three";

export const RAMP_MODES = ["Marble", "Life", "Depth", "Lateral", "Speed"];

const p = (key, label, min, max, step, def) => ({ key, label, min, max, step, def });

export const FORM_SCHEMAS = {
    1: {
        label: "Silk Koi 3D", membrane: true, defaults: { lengthScale: 1.0, swimAmp: 0.38, swimFreq: 5.0, swimSpeed: 1.1, girth: 0.9, tailFlare: 0.58, dorsalSpan: 0.46, pectSpan: 0.52 },
        controls: [
            p("lengthScale", "Body Length", 0.6, 1.5, 0.01, 1.0),
            p("swimAmp", "Lateral Swim Wave", 0.0, 0.85, 0.01, 0.42),
            p("swimFreq", "Wave Frequency", 2.0, 9.0, 0.1, 5.2),
            p("swimSpeed", "Swim Rate", 0.2, 3.0, 0.05, 1.15),
            p("girth", "Torso Girth", 0.45, 1.6, 0.01, 0.9),
            p("tailFlare", "Butterfly Tail Flare", 0.2, 0.95, 0.01, 0.56),
            p("dorsalSpan", "Dorsal Veil Height", 0.05, 0.9, 0.01, 0.42),
            p("pectSpan", "Pectoral Fan Span", 0.05, 0.95, 0.01, 0.48)
        ]
    },
    2: {
        label: "Fiber Halo 3D", membrane: false, defaults: { arcCount: 13, radius0: 1.05, radiusStep: 0.34, bundleWidth: 0.11, sweepStart: 0.22, sweepEnd: 2.05, planeTwist: 0.06, depthStep: 0.24 },
        controls: [
            p("arcCount", "Arc Bands", 4, 22, 1, 13),
            p("radius0", "Inner Radius", 0.4, 2.2, 0.01, 1.05),
            p("radiusStep", "Radius Spacing", 0.12, 0.6, 0.01, 0.34),
            p("bundleWidth", "Fiber Bundle Width", 0.02, 0.32, 0.005, 0.11),
            p("sweepStart", "Arc Start (rad)", -0.3, 1.2, 0.01, 0.22),
            p("sweepEnd", "Arc End (rad)", 1.2, 3.0, 0.01, 2.05),
            p("planeTwist", "Per-Arc Yaw Twist", -0.2, 0.2, 0.005, 0.06),
            p("depthStep", "Per-Arc Depth Stagger", -0.6, 0.6, 0.01, 0.24)
        ]
    },
    3: {
        label: "Abyssal Crest 3D", membrane: true, defaults: { waveHeight: 1.55, barrelRadius: 0.62, curlAngle: 4.1, spanWidth: 3.0, combFreq: 46.0, shear: 0.25, sprayForce: 0.75, faceLength: 2.8 },
        controls: [
            p("waveHeight", "Wave Height", 0.8, 3.0, 0.05, 1.55),
            p("barrelRadius", "Barrel Curl Radius", 0.15, 0.95, 0.01, 0.62),
            p("curlAngle", "Lip Roll Angle (rad)", 2.0, 5.8, 0.05, 4.1),
            p("spanWidth", "Crest Span", 1.5, 5.5, 0.05, 3.0),
            p("combFreq", "Combed Filament Freq", 10.0, 90.0, 1.0, 46.0),
            p("shear", "Along-Crest Shear", -1.0, 1.0, 0.01, 0.25),
            p("sprayForce", "Lip Spray Velocity", 0.0, 2.5, 0.05, 0.75),
            p("faceLength", "Open-Water Run-Up", 1.0, 4.2, 0.05, 2.8)
        ]
    },
    4: {
        label: "Emerald Bloom 3D", membrane: true, defaults: { coreRadius: 0.86, domeHeight: 0.40, ringRadius: 0.98, tiltDeg: 24, petalLen: 2.45, petalWidth: 0.78, petalCup: 0.85, fountainHeight: 2.2 },
        controls: [
            p("coreRadius", "Beaded Dome Radius", 0.4, 1.5, 0.01, 0.86),
            p("domeHeight", "Dome Height", 0.1, 1.1, 0.01, 0.40),
            p("ringRadius", "Pearl Ring Radius", 0.5, 1.6, 0.01, 0.98),
            p("tiltDeg", "Core Tilt (deg)", -45, 55, 1, 24),
            p("petalLen", "Petal Length", 1.0, 3.6, 0.05, 2.45),
            p("petalWidth", "Petal Width", 0.25, 1.2, 0.01, 0.78),
            p("petalCup", "Petal Cup & Lift", -0.4, 1.4, 0.01, 0.85),
            p("fountainHeight", "Fountain Height", 0.5, 3.6, 0.05, 2.2)
        ]
    },
    5: {
        label: "Curl Silk Fold 3D", membrane: true, defaults: { foldAmp: 0.72, foldFreq: 2.4, ribbonWidth: 1.1, twist: 2.6, sheetSpread: 0.55, driftSpeed: 0.5, fray: 0.22, lift: 0.2 },
        controls: [
            p("foldAmp", "Fold Amplitude", 0.1, 1.5, 0.01, 0.72),
            p("foldFreq", "Fold Frequency", 0.6, 5.5, 0.05, 2.4),
            p("ribbonWidth", "Silk Sheet Width", 0.3, 2.2, 0.01, 1.15),
            p("twist", "Sheet Twist", -5.0, 5.0, 0.05, 2.6),
            p("sheetSpread", "Inter-Sheet Spread", 0.0, 1.4, 0.01, 0.55),
            p("driftSpeed", "Fold Drift Rate", 0.0, 1.8, 0.01, 0.55),
            p("fray", "Edge Curl Fray", 0.0, 1.0, 0.01, 0.22),
            p("lift", "Diagonal Lift", -0.8, 0.8, 0.01, 0.2)
        ]
    },
    6: {
        label: "Aizawa Attractor 3D", membrane: false, defaults: { scale: 1.35, tubeRadius: 0.065, beadTrails: 6.0, spread: 0.45, spin: 0.12, lineStride: 37.0, jitter: 0.02, lift: 0.0 },
        controls: [
            p("scale", "Attractor Scale", 0.5, 3.6, 0.05, 1.35),
            p("tubeRadius", "Streamline Tube Radius", 0.005, 0.22, 0.005, 0.065),
            p("beadTrails", "Comet Trail Beads", 1.0, 12.0, 1.0, 6.0),
            p("spread", "Multi-Lane Spread", 0.0, 1.5, 0.01, 0.45),
            p("spin", "Global Y Spin", -0.8, 0.8, 0.01, 0.12),
            p("lineStride", "Filament Phase Stride", 7.0, 120.0, 1.0, 37.0),
            p("jitter", "Micro Jitter", 0.0, 0.12, 0.002, 0.02),
            p("lift", "Vertical Offset", -1.0, 1.0, 0.01, 0.0)
        ]
    },
    7: {
        label: "Twin Fiber Helix 3D", membrane: true, defaults: { radius: 0.62, turns: 2.2, ribbonWidth: 0.34, length: 5.2, rungs: 18.0, fray: 0.3, tiltDeg: 22, speedMul: 1.0 },
        controls: [
            p("radius", "Helix Radius", 0.15, 1.3, 0.01, 0.62),
            p("turns", "Turn Count", 0.5, 5.0, 0.05, 2.2),
            p("ribbonWidth", "Ribbon Width", 0.05, 0.8, 0.01, 0.34),
            p("length", "Axial Length", 2.0, 7.5, 0.05, 5.2),
            p("rungs", "Cross Rung Density", 0.0, 40.0, 1.0, 18.0),
            p("fray", "Outer Curl Fray", 0.0, 1.0, 0.01, 0.3),
            p("tiltDeg", "Axis Tilt (deg)", -60, 60, 1, 22),
            p("speedMul", "Phase Rate", 0.1, 2.5, 0.05, 1.0)
        ]
    },
    8: {
        label: "Accretion Vortex 3D", membrane: true, defaults: { rInner: 0.32, rOuter: 2.3, spiralK: 2.6, arms: 3.0, thickness: 0.12, tiltDeg: 24, jetHeight: 1.4, spinSpeed: 0.7 },
        controls: [
            p("rInner", "Inner Event Radius", 0.08, 0.9, 0.01, 0.32),
            p("rOuter", "Outer Disk Radius", 1.0, 3.6, 0.05, 2.3),
            p("spiralK", "Log-Spiral Pitch", 0.5, 6.0, 0.05, 2.6),
            p("arms", "Spiral Arms", 1.0, 6.0, 1.0, 3.0),
            p("thickness", "Disk Thickness", 0.01, 0.5, 0.01, 0.12),
            p("tiltDeg", "Disk Inclination (deg)", 0, 75, 1, 24),
            p("jetHeight", "Polar Jet Height", 0.0, 3.0, 0.05, 1.4),
            p("spinSpeed", "Orbital Rate", 0.1, 2.5, 0.05, 0.7)
        ]
    },
    9: {
        label: "Torus Knot Fibers 3D", membrane: false, defaults: { kp: 2.0, kq: 3.0, radius: 1.35, tubeRadius: 0.42, bundleSpread: 0.16, fiberCount: 28.0, twist: 9.0, scale: 1.0 },
        controls: [
            p("kp", "Knot P (meridian)", 2.0, 5.0, 1.0, 2.0),
            p("kq", "Knot Q (longitudinal)", 2.0, 7.0, 1.0, 3.0),
            p("radius", "Major Radius", 0.6, 2.2, 0.01, 1.35),
            p("tubeRadius", "Minor Lobe Radius", 0.1, 0.9, 0.01, 0.42),
            p("bundleSpread", "Fiber Bundle Spread", 0.02, 0.45, 0.005, 0.16),
            p("fiberCount", "Bundle Fibers", 4.0, 60.0, 1.0, 28.0),
            p("twist", "Bundle Twist", -20.0, 20.0, 0.5, 9.0),
            p("scale", "Overall Scale", 0.5, 1.6, 0.01, 1.0)
        ]
    },
    10: {
        label: "Dipole Corona 3D", membrane: false, defaults: { shellRadius: 0.42, lineLoops: 22.0, dipoleTilt: 18.0, coreBeads: 1.0, lineSpread: 0.35, pulse: 0.5, drift: 0.25, flatten: 1.0 },
        controls: [
            p("shellRadius", "Core Shell Radius", 0.15, 0.9, 0.01, 0.42),
            p("lineLoops", "Magnetic Loop Count", 6.0, 44.0, 1.0, 22.0),
            p("dipoleTilt", "Dipole Tilt (deg)", -45, 45, 1, 18),
            p("coreBeads", "Shell Bead Density", 0.2, 2.0, 0.05, 1.0),
            p("lineSpread", "L-Shell Spread", 0.05, 1.0, 0.01, 0.35),
            p("pulse", "Coronal Pulse", 0.0, 1.5, 0.01, 0.5),
            p("drift", "Azimuthal Drift", -1.0, 1.0, 0.01, 0.25),
            p("flatten", "Polar Flattening", 0.5, 1.5, 0.01, 1.0)
        ]
    }
};

const CAM_REF = {
    koi:    { fov: 36, az: 0.44, el: 0.27, dist: 5.8, target: [-0.28, 0.06, 0.0], focusDist: 5.65, aperture: 0.50, roll: -0.06 },
    halo:   { fov: 40, az: 0.16, el: 0.08, dist: 6.6, target: [0.30, 0.30, 0.0], focusDist: 6.45, aperture: 1.20, roll: -0.10 },
    crest:  { fov: 38, az: -0.30, el: 0.06, dist: 5.6, target: [-0.45, 0.18, 0.0], focusDist: 5.45, aperture: 0.45, roll: 0.0 },
    bloom:  { fov: 38, az: 0.28, el: 0.34, dist: 6.4, target: [0.0, 0.42, 0.0], focusDist: 6.2, aperture: 0.38, roll: -0.04 },
    silk:   { fov: 36, az: 0.36, el: 0.26, dist: 5.9, target: [0.0, 0.05, 0.0], focusDist: 5.7, aperture: 0.65, roll: -0.08 },
    aizawa: { fov: 38, az: 0.55, el: 0.26, dist: 5.4, target: [0.0, 0.05, 0.0], focusDist: 5.3, aperture: 0.40, roll: 0.0 },
    helix:  { fov: 38, az: 0.30, el: 0.22, dist: 6.1, target: [0.0, 0.0, 0.0], focusDist: 5.9, aperture: 0.50, roll: -0.12 },
    vortex: { fov: 38, az: 0.25, el: 0.42, dist: 5.8, target: [0.0, 0.0, 0.0], focusDist: 5.6, aperture: 0.55, roll: 0.0 },
    knot:   { fov: 38, az: 0.45, el: 0.25, dist: 6.0, target: [0.0, 0.0, 0.0], focusDist: 5.9, aperture: 0.55, roll: 0.0 },
    corona: { fov: 38, az: 0.35, el: 0.20, dist: 5.9, target: [0.0, 0.05, 0.0], focusDist: 5.8, aperture: 0.50, roll: 0.0 }
};

export const GLOBAL_DEFAULTS = Object.freeze({
    count: 180000, lineCount: 320, pointSize: 1.0, stretch: 2.8, opacity: 0.85,
    curlScale: 1.1, curlStrength: 0.12, curlSpeed: 0.25, vortex: 0.0, fray: 0.5,
    rampMode: 0, hueShift: 0.0, iridescence: 0.25,
    membraneOpacity: 0.45, lineOpacity: 0.75, sparkle: 0.7, bokehBias: 1.0,
    exposure: 1.15, glareStrength: 0.75, glareThreshold: 0.55, glareRadius: 1.0,
    vignette: 0.35, grain: 0.035, chroma: 0.15,
    bgColor: "#04070d", hazeColor: "#16233d", hazeDensity: 0.35,
    speed: 1.0, seed: 1.0, autoOrbit: 0.0
});

export const XParticle3DPresets = [
    {
        id: "koi3d", name: "Silk Koi 3D", family: "Organic", formId: 1, ref: "2fce · Fish", icon: "fa-fish-fins",
        note: "Volumetric elliptical koi torso + butterfly caudal fan, dorsal & paired pectoral veils in true 3D",
        colors: ["#ff9438", "#3f7dff", "#9a6bff", "#ffc766"],
        globals: { count: 190000, lineCount: 300, pointSize: 1.0, stretch: 3.0, opacity: 0.85, curlScale: 1.3, curlStrength: 0.08, fray: 0.45, rampMode: 0, iridescence: 0.28, membraneOpacity: 0.26, lineOpacity: 0.75, sparkle: 0.75, exposure: 1.15, glareStrength: 0.65, glareThreshold: 0.62, bgColor: "#03060c", hazeColor: "#161f38", hazeDensity: 0.30 },
        formParams: { ...FORM_SCHEMAS[1].defaults },
        camera: { ...CAM_REF.koi }
    },
    {
        id: "halo3d", name: "Fiber Halo 3D", family: "Fiber", formId: 2, ref: "f99a · Arcs", icon: "fa-circle-nodes",
        note: "Depth-staggered 3D fiber-optic arc bundles with real focal-plane CoC bokeh",
        colors: ["#d8f3f7", "#a8d8e2", "#f4fcfd", "#7faab5"],
        globals: { count: 150000, lineCount: 420, pointSize: 0.9, stretch: 2.0, opacity: 0.8, curlScale: 1.5, curlStrength: 0.02, fray: 0.18, rampMode: 2, iridescence: 0.06, lineOpacity: 0.8, sparkle: 0.7, bokehBias: 1.4, exposure: 1.02, glareStrength: 0.55, glareThreshold: 0.68, bgColor: "#1b2124", hazeColor: "#3a4a50", hazeDensity: 0.32 },
        formParams: { ...FORM_SCHEMAS[2].defaults },
        camera: { ...CAM_REF.halo }
    },
    {
        id: "crest3d", name: "Abyssal Crest 3D", family: "Fluid", formId: 3, ref: "7d01 · Wave", icon: "fa-water",
        note: "Hollow 3D breaking-wave barrel, combed run-up streamlines & ballistic lip spray",
        colors: ["#0f6bff", "#8fd6ff", "#06349a", "#eef9ff"],
        globals: { count: 180000, lineCount: 300, pointSize: 0.95, stretch: 3.2, opacity: 0.85, curlScale: 1.2, curlStrength: 0.05, fray: 0.3, rampMode: 1, iridescence: 0.10, membraneOpacity: 0.32, lineOpacity: 0.75, sparkle: 0.85, exposure: 1.12, glareStrength: 0.65, glareThreshold: 0.60, bgColor: "#01061d", hazeColor: "#0a2f78", hazeDensity: 0.28 },
        formParams: { ...FORM_SCHEMAS[3].defaults },
        camera: { ...CAM_REF.crest }
    },
    {
        id: "bloom3d", name: "Emerald Bloom 3D", family: "Organic", formId: 4, ref: "ade5 · Flower", icon: "fa-spa",
        note: "Hex/Fibonacci-beaded 3D dome, 48-pearl tilted ring, cupped petals & 3D fountains",
        colors: ["#36ff8c", "#1fb6ff", "#9dffc0", "#0b6fa8"],
        globals: { count: 170000, lineCount: 300, pointSize: 0.95, stretch: 2.6, opacity: 0.82, curlScale: 1.4, curlStrength: 0.05, fray: 0.35, rampMode: 2, iridescence: 0.16, membraneOpacity: 0.30, lineOpacity: 0.62, sparkle: 0.75, exposure: 1.08, glareStrength: 0.6, glareThreshold: 0.62, bgColor: "#020e18", hazeColor: "#0b4a3c", hazeDensity: 0.26 },
        formParams: { ...FORM_SCHEMAS[4].defaults },
        camera: { ...CAM_REF.bloom }
    },
    {
        id: "silk3d", name: "Molten Curl Silk", family: "Fluid", formId: 5, ref: "2fce · Abstract", icon: "fa-wind",
        note: "Interpenetrating domain-warped 3D silk folds — closer to abstract XParticles cloth advection",
        colors: ["#ff9438", "#4a86ff", "#a678ff", "#ffcf7a"],
        globals: { count: 200000, lineCount: 320, pointSize: 0.95, stretch: 3.2, opacity: 0.82, curlScale: 1.05, curlStrength: 0.10, curlSpeed: 0.25, fray: 0.45, rampMode: 0, iridescence: 0.3, membraneOpacity: 0.32, lineOpacity: 0.68, sparkle: 0.8, exposure: 1.15, glareStrength: 0.65, glareThreshold: 0.60, bgColor: "#03050b", hazeColor: "#1c1930", hazeDensity: 0.28 },
        formParams: { ...FORM_SCHEMAS[5].defaults },
        camera: { ...CAM_REF.silk }
    },
    {
        id: "aizawa3d", name: "Aizawa Trajectory", family: "Attractor", formId: 6, ref: "Strange Attractor", icon: "fa-atom",
        note: "True chaotic Aizawa ODE trajectory in a float texture · multi-lane comet trails",
        colors: ["#ffb060", "#57c8ff", "#c49bff", "#fff0c2"],
        globals: { count: 180000, lineCount: 160, pointSize: 1.2, stretch: 3.6, opacity: 0.95, curlScale: 2.0, curlStrength: 0.02, fray: 0.2, rampMode: 3, iridescence: 0.25, membraneOpacity: 0.0, lineOpacity: 0.65, sparkle: 0.7, exposure: 1.35, glareStrength: 0.75, glareThreshold: 0.55, bgColor: "#04060d", hazeColor: "#1b2742", hazeDensity: 0.28 },
        formParams: { ...FORM_SCHEMAS[6].defaults },
        camera: { ...CAM_REF.aizawa }
    },
    {
        id: "helix3d", name: "Twin Fiber Helix", family: "Organic", formId: 7, ref: "DNA Silk", icon: "fa-dna",
        note: "Coral-orchid & cyan 3D helical ribbons with cross rungs and curl fray",
        colors: ["#ff5d8f", "#4fd8ff", "#c49bff", "#ffc2d4"],
        globals: { count: 160000, lineCount: 260, pointSize: 0.95, stretch: 3.0, opacity: 0.72, curlStrength: 0.07, fray: 0.35, rampMode: 3, membraneOpacity: 0.26, lineOpacity: 0.65, exposure: 1.1, glareStrength: 0.6, glareThreshold: 0.62, bgColor: "#05060e", hazeColor: "#2c1535", hazeDensity: 0.26 },
        formParams: { ...FORM_SCHEMAS[7].defaults },
        camera: { ...CAM_REF.helix }
    },
    {
        id: "vortex3d", name: "Solar Accretion Disk", family: "Vortex", formId: 8, ref: "3D Disk + Jet", icon: "fa-meteor",
        note: "Inclined 3D log-spiral accretion sheet with orbital shear & bipolar particle jets",
        colors: ["#ff9436", "#ffd588", "#67d5ff", "#c2571b"],
        globals: { count: 190000, lineCount: 260, pointSize: 0.95, stretch: 3.2, opacity: 0.75, vortex: 0.18, curlStrength: 0.05, rampMode: 2, membraneOpacity: 0.16, lineOpacity: 0.6, exposure: 1.12, glareStrength: 0.68, glareThreshold: 0.58, bgColor: "#05050a", hazeColor: "#331a10", hazeDensity: 0.28 },
        formParams: { ...FORM_SCHEMAS[8].defaults },
        camera: { ...CAM_REF.vortex }
    },
    {
        id: "knot3d", name: "Torus Knot Lightpipe", family: "Fiber", formId: 9, ref: "(2,3) Knot", icon: "fa-circle-nodes",
        note: "Twisted 3D fiber-optic bundle wrapped around a (p,q) torus knot",
        colors: ["#8fd0ff", "#5d9dff", "#b39aff", "#dff3ff"],
        globals: { count: 150000, lineCount: 220, pointSize: 0.85, stretch: 2.2, opacity: 0.72, curlStrength: 0.025, rampMode: 3, membraneOpacity: 0.0, lineOpacity: 0.7, bokehBias: 1.2, exposure: 1.08, glareStrength: 0.62, glareThreshold: 0.62, bgColor: "#060a12", hazeColor: "#1c2f4a", hazeDensity: 0.28 },
        formParams: { ...FORM_SCHEMAS[9].defaults },
        camera: { ...CAM_REF.knot }
    },
    {
        id: "corona3d", name: "Dipole Corona", family: "Vortex", formId: 10, ref: "L-Shell Loops", icon: "fa-burst",
        note: "Beaded ion core wrapped in 3D magnetic dipole field-line loops",
        colors: ["#7dffc8", "#54d8ff", "#b78bff", "#e8fff6"],
        globals: { count: 165000, lineCount: 220, pointSize: 0.9, stretch: 2.6, opacity: 0.78, curlStrength: 0.04, rampMode: 2, membraneOpacity: 0.0, lineOpacity: 0.65, exposure: 1.1, glareStrength: 0.65, glareThreshold: 0.60, bgColor: "#040a12", hazeColor: "#123a3c", hazeDensity: 0.28 },
        formParams: { ...FORM_SCHEMAS[10].defaults },
        camera: { ...CAM_REF.corona }
    }
];

export function ClonePreset(src) {
    return JSON.parse(JSON.stringify(src));
}

export function NormalizePreset(raw) {
    const formId = FORM_SCHEMAS[raw?.formId] ? raw.formId : 1;
    const base = XParticle3DPresets.find(x => x.formId === formId) || XParticle3DPresets[0];
    const schema = FORM_SCHEMAS[formId];
    const globals = { ...GLOBAL_DEFAULTS, ...base.globals, ...(raw?.globals || {}) };
    for (const k of ["count", "lineCount"]) {
        if (Number.isFinite(+globals[k])) globals[k] = Math.max(0, Math.round(+globals[k]));
    }
    const formParams = { ...schema.defaults };
    for (const c of schema.controls) {
        const v = +(raw?.formParams?.[c.key]);
        if (Number.isFinite(v)) formParams[c.key] = Math.max(c.min, Math.min(c.max, v));
    }
    const colors = Array.isArray(raw?.colors) && raw.colors.length === 4 ? raw.colors.slice() : base.colors.slice();
    return {
        version: 1,
        id: String(raw?.id || base.id),
        name: String(raw?.name || base.name),
        family: String(raw?.family || base.family),
        formId,
        ref: String(raw?.ref || base.ref || "Custom"),
        icon: String(raw?.icon || base.icon || "fa-wand-magic-sparkles"),
        note: String(raw?.note || base.note || "Custom XParticle 3D preset"),
        colors,
        globals,
        formParams,
        camera: { ...base.camera, ...(raw?.camera || {}) }
    };
}

// ── Shared 3D GLSL form library ───────────────────────────────────────────────
const FORM_GLSL = /* glsl */`
    #define TAU 6.28318530718
    #define PI  3.14159265359

    uniform int   uForm;
    uniform float uTime;
    uniform float uSeed;
    uniform vec4  uFormA;
    uniform vec4  uFormB;
    uniform float uCurlScale;
    uniform float uCurlStrength;
    uniform float uCurlSpeed;
    uniform float uVortex;
    uniform float uFray;
    uniform vec3  uCol0;
    uniform vec3  uCol1;
    uniform vec3  uCol2;
    uniform vec3  uCol3;
    uniform float uHueShift;
    uniform float uIrid;
    uniform int   uRampMode;
    uniform sampler2D uTrajTex;
    uniform int   uTrajLen;

    float hash11(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
    float hash31(vec3 p3) {
        p3 = fract(p3 * 0.1031);
        p3 += dot(p3, p3.zyx + 31.32);
        return fract((p3.x + p3.y) * p3.z);
    }
    vec3 hash33(vec3 p3) {
        p3 = fract(p3 * vec3(0.1031, 0.1030, 0.0973));
        p3 += dot(p3, p3.yxz + 33.33);
        return fract((p3.xxy + p3.yxx) * p3.zyx);
    }
    mat3 rotX(float a) { float c = cos(a), s = sin(a); return mat3(1,0,0, 0,c,s, 0,-s,c); }
    mat3 rotY(float a) { float c = cos(a), s = sin(a); return mat3(c,0,-s, 0,1,0, s,0,c); }
    mat3 rotZ(float a) { float c = cos(a), s = sin(a); return mat3(c,s,0, -s,c,0, 0,0,1); }

    // Ashima 3D simplex noise (compact) + vector-potential 3D curl
    vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
    vec4 mod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
    vec4 permute(vec4 x) { return mod289(((x*34.0)+1.0)*x); }
    vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }
    float snoise(vec3 v) {
        const vec2 C = vec2(1.0/6.0, 1.0/3.0);
        const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
        vec3 i = floor(v + dot(v, C.yyy));
        vec3 x0 = v - i + dot(i, C.xxx);
        vec3 g = step(x0.yzx, x0.xyz);
        vec3 l = 1.0 - g;
        vec3 i1 = min(g.xyz, l.zxy);
        vec3 i2 = max(g.xyz, l.zxy);
        vec3 x1 = x0 - i1 + C.xxx;
        vec3 x2 = x0 - i2 + C.yyy;
        vec3 x3 = x0 - D.yyy;
        i = mod289(i);
        vec4 pp = permute(permute(permute(i.z + vec4(0.0, i1.z, i2.z, 1.0)) + i.y + vec4(0.0, i1.y, i2.y, 1.0)) + i.x + vec4(0.0, i1.x, i2.x, 1.0));
        float n_ = 0.142857142857;
        vec3 ns = n_ * D.wyz - D.xzx;
        vec4 j = pp - 49.0 * floor(pp * ns.z * ns.z);
        vec4 x_ = floor(j * ns.z);
        vec4 y_ = floor(j - 7.0 * x_);
        vec4 x = x_ * ns.x + ns.yyyy;
        vec4 y = y_ * ns.x + ns.yyyy;
        vec4 h = 1.0 - abs(x) - abs(y);
        vec4 b0 = vec4(x.xy, y.xy);
        vec4 b1 = vec4(x.zw, y.zw);
        vec4 s0 = floor(b0)*2.0 + 1.0;
        vec4 s1 = floor(b1)*2.0 + 1.0;
        vec4 sh = -step(h, vec4(0.0));
        vec4 a0 = b0.xzyw + s0.xzyw*sh.xxyy;
        vec4 a1 = b1.xzyw + s1.xzyw*sh.zzww;
        vec3 p0 = vec3(a0.xy, h.x);
        vec3 p1 = vec3(a0.zw, h.y);
        vec3 p2 = vec3(a1.xy, h.z);
        vec3 p3 = vec3(a1.zw, h.w);
        vec4 norm = taylorInvSqrt(vec4(dot(p0,p0), dot(p1,p1), dot(p2,p2), dot(p3,p3)));
        p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
        vec4 m = max(0.6 - vec4(dot(x0,x0), dot(x1,x1), dot(x2,x2), dot(x3,x3)), 0.0);
        m = m * m;
        return 42.0 * dot(m*m, vec4(dot(p0,x0), dot(p1,x1), dot(p2,x2), dot(p3,x3)));
    }
    vec3 noiseVec3(vec3 p) {
        return vec3(snoise(p), snoise(p + vec3(19.1, 33.4, 47.2)), snoise(p + vec3(73.2, 11.7, 29.5)));
    }
    vec3 curl3(vec3 p) {
        const float e = 0.12;
        vec3 dx = vec3(e, 0.0, 0.0), dy = vec3(0.0, e, 0.0), dz = vec3(0.0, 0.0, e);
        vec3 px0 = noiseVec3(p - dx), px1 = noiseVec3(p + dx);
        vec3 py0 = noiseVec3(p - dy), py1 = noiseVec3(p + dy);
        vec3 pz0 = noiseVec3(p - dz), pz1 = noiseVec3(p + dz);
        float x = (py1.z - py0.z) - (pz1.y - pz0.y);
        float y = (pz1.x - pz0.x) - (px1.z - px0.z);
        float z = (px1.y - px0.y) - (py1.x - py0.x);
        return vec3(x, y, z) / (2.0 * e);
    }
    // Cheap 2-potential curl for per-particle fray (6 simplex calls instead of 18)
    vec3 curlFast(vec3 p) {
        const float e = 0.14;
        float a0 = snoise(p - vec3(0.0, e, 0.0)), a1 = snoise(p + vec3(0.0, e, 0.0));
        float b0 = snoise(p - vec3(0.0, 0.0, e)), b1 = snoise(p + vec3(0.0, 0.0, e));
        float c0 = snoise(p.yzx - vec3(e, 0.0, 0.0)), c1 = snoise(p.yzx + vec3(e, 0.0, 0.0));
        float d0 = snoise(p.zxy - vec3(0.0, e, 0.0)), d1 = snoise(p.zxy + vec3(0.0, e, 0.0));
        return vec3((a1 - a0) - (b1 - b0), (b1 - b0) - (c1 - c0), (c1 - c0) - (d1 - d0)) / (2.0 * e);
    }

    vec3 hueRotate(vec3 c, float a) {
        const vec3 k = vec3(0.57735);
        float ca = cos(a), sa = sin(a);
        return clamp(c * ca + cross(k, c) * sa + k * dot(k, c) * (1.0 - ca), 0.0, 4.0);
    }

    vec3 RampColor(float m, float life, float depth01, float lateral, float speed01) {
        float t = m;
        if (uRampMode == 1) t = life;
        else if (uRampMode == 2) t = depth01;
        else if (uRampMode == 3) t = lateral;
        else if (uRampMode == 4) t = speed01;
        t = fract(t + uHueShift);
        vec3 c = t < 0.34 ? mix(uCol0, uCol1, smoothstep(0.0, 0.34, t))
               : t < 0.68 ? mix(uCol1, uCol2, smoothstep(0.34, 0.68, t))
                          : mix(uCol2, uCol3, smoothstep(0.68, 1.0, t));
        // Subtle thin-film iridescent sheen
        vec3 film = 0.5 + 0.5 * cos(TAU * (vec3(0.0, 0.33, 0.67) + m * 2.1 + depth01 * 1.4 + uTime * 0.03));
        return mix(c, c * (0.65 + 0.7 * film), uIrid);
    }

    vec3 ApplyForces(vec3 pos, float weight, float phase) {
        vec3 q = pos;
        if (abs(uVortex) > 0.001) {
            float r = length(q.xz) + 0.25;
            float ang = uVortex * weight / r + uTime * uVortex * 0.12;
            q = rotY(ang) * q;
        }
        if (uCurlStrength > 0.001 && weight > 0.001) {
            vec3 c = curlFast(q * uCurlScale + vec3(uSeed * 3.7, uTime * uCurlSpeed, phase));
            q += c * uCurlStrength * weight;
        }
        return q;
    }

    // ── Form 1: Volumetric Koi (Y dorsal-up, Z lateral swim, +X forward) ──────
    vec3 KoiSpine3(float s, float t) {
        float x = mix(-2.15, 1.55, s) * uFormA.x;
        float amp = mix(0.95, 0.16, smoothstep(0.04, 0.92, s)) * uFormA.y;
        float z = amp * sin(s * uFormA.z - t * uFormA.w) + 0.08 * sin(t * 0.35);
        float y = (s - 0.46) * 0.38 + 0.10 * sin(s * 3.0 - t * 0.5) + 0.04 * sin(t * 0.4);
        return vec3(x, y, z);
    }
    void KoiFrame3(float s, float t, out vec3 C, out vec3 T, out vec3 U, out vec3 S) {
        C = KoiSpine3(s, t);
        T = normalize(KoiSpine3(min(s + 0.006, 1.0), t) - KoiSpine3(max(s - 0.006, 0.0), t));
        U = normalize(vec3(0.0, 1.0, 0.0) - T * T.y);
        S = normalize(cross(T, U));
    }
    void KoiRadii(float s, float t, out float ry, out float rz) {
        float g = uFormB.x;
        float trunk = 0.46 * exp(-pow((s - 0.61) / 0.23, 2.0));
        float head  = 0.28 * exp(-pow((s - 0.87) / 0.10, 2.0));
        float wrist = 0.105 * exp(-pow((s - 0.24) / 0.09, 2.0));
        float cap   = sqrt(max(0.22, 1.0 - pow(max(0.0, (s - 0.955) / 0.045), 2.0)));
        float bodyY = max(trunk, max(head, wrist)) * g * (s > 0.955 ? cap : 1.0);
        float bodyZ = bodyY * 0.60;
        float tailY = mix(uFormB.y, 0.09 * g, smoothstep(0.0, 0.24, s)) * (1.0 + 0.06 * sin(t * 1.6 + s * 8.0));
        if (s < 0.24) {
            float b = (1.0 - smoothstep(0.10, 0.24, s));
            ry = mix(bodyY, max(tailY, bodyY), b);
            rz = mix(bodyZ, 0.024 * g, b);
        } else { ry = bodyY; rz = bodyZ; }
    }
    float KoiStartS(float theta) {
        // Two-lobed caudal fan: notch at lateral midline (cos(theta) ~ 0) for s < 0.24
        float lobe = abs(cos(theta));
        return 0.085 * pow(1.0 - lobe, 1.4);
    }
    vec3 KoiTorsoPoint(float sRaw, float theta, float t) {
        float s = mix(KoiStartS(theta), 1.0, clamp(sRaw, 0.0, 1.0));
        vec3 C, T, U, S; KoiFrame3(s, t, C, T, U, S);
        float ry, rz; KoiRadii(s, t, ry, rz);
        float cy = cos(theta), sz = sin(theta);
        float finWave = s < 0.26 ? (0.26 - s) * 0.35 * sin(theta * 3.0 + s * 14.0 - t * 2.0) : 0.0;
        return C + U * (cy * ry) + S * (sz * rz + finWave);
    }
    vec3 KoiFinPoint(int finKind, float u, float w, float side, float t) {
        if (finKind == 0) {
            // Dorsal veil above +U, s in [0.72 -> 0.30]
            float s = mix(0.72, 0.30, u);
            vec3 C, T, U, S; KoiFrame3(s, t, C, T, U, S);
            float ry, rz; KoiRadii(s, t, ry, rz);
            float span = uFormB.z * sin(PI * clamp(u * 0.92 + 0.04, 0.0, 1.0)) * (0.8 + 0.25 * sin(u * 7.0 - t * 1.4));
            return C + U * (ry * 0.96 + w * span) - T * (w * w * 0.10) + S * (0.03 * sin(w * 5.0 + u * 9.0 - t * 1.8) * w);
        }
        // Paired pectoral fans sweeping back & outward (+/- S) with rowing stroke
        float row = sin(t * 1.5 + side * 0.8) * 0.16;
        float s = 0.74 - w * (0.22 + 0.10 * u) - (u - 0.5) * 0.07 * (1.0 - w * 0.4);
        vec3 C, T, U, S; KoiFrame3(s, t, C, T, U, S);
        float ry, rz; KoiRadii(s, t, ry, rz);
        float fan = sin(PI * clamp(u * 0.9 + 0.05, 0.0, 1.0));
        float span = uFormB.w * w * fan;
        return C + U * (-ry * 0.35 - w * (0.14 + row * 0.2)) + S * side * (rz * 0.85 + span) - T * (w * w * 0.16) + U * (sin(w * 6.0 - t * 2.2 + u * 4.0) * 0.03 * w);
    }

    // ── Form 2: Depth-staggered 3D fiber arcs ────────────────────────────────
    vec3 HaloArcPoint(float bandF, float ang, float radialOff, float t) {
        float n = max(2.0, uFormA.x);
        float mid = (n - 1.0) * 0.5;
        float k = clamp(bandF, 0.0, n - 1.0);
        float r = uFormA.y + k * uFormA.z + radialOff + 0.015 * sin(t * 0.3 + k);
        float yaw = (k - mid) * uFormB.z + 0.32;
        float pitch = -0.18 + (k - mid) * 0.012;
        vec3 c = vec3(-0.55, -2.35, (k - mid) * uFormB.w);
        vec3 local = vec3(cos(ang) * r, sin(ang) * r, 0.0);
        return c + rotY(yaw) * rotX(pitch) * local;
    }

    // ── Form 3: Hollow 3D breaking-wave barrel ──────────────────────────────
    vec3 WavePoint(float u, float v, float t) {
        float span = uFormA.w;
        float H = uFormA.x * (0.92 + 0.10 * cos((u - 0.5) * 2.4));
        float R = uFormA.y * (0.94 + 0.12 * u);
        float run = uFormB.w;
        float split = 0.55;
        // Crest top where the face transitions into the pitching lip
        vec2 P0 = vec2(-0.55, H - 0.95);
        float lx, ly;
        if (v <= split) {
            float q = v / split;
            lx = P0.x - run * (1.0 - pow(q, 0.82));
            ly = -0.95 + (P0.y + 0.95) * pow(q, 1.65);
        } else {
            float q = (v - split) / (1.0 - split);
            float phi = q * uFormA.z;
            // Log-shrinking C barrel: rises over crest (+X,+Y), pitches forward & curls under
            float r = R * (1.0 - 0.085 * phi);
            lx = P0.x + R - r * cos(phi) + q * q * 0.10;
            ly = P0.y + r * sin(phi);
        }
        float bow = cos((u - 0.5) * 3.14159) * 0.22;
        float zSpan = (u - 0.5) * span + (v - 0.4) * uFormB.y * 0.55 + sin(u * 3.0 + t * 0.25) * 0.05;
        float ripple = sin(v * uFormB.x * 0.35 + u * 9.0 - t * 1.1) * 0.014 * smoothstep(0.08, 0.9, v);
        float chop = snoise(vec3(lx * 0.9, v * 2.6 - t * 0.25, zSpan)) * 0.035 * v;
        return vec3(lx + bow + ripple + chop, ly + ripple * 0.6, zSpan);
    }
    vec3 WaveLipPoint(float u, float t) { return WavePoint(u, 0.995, t); }

    // ── Form 4: Emerald Bloom (beaded dome + tilted pearl ring + cupped petals) ─
    mat3 BloomTilt() { return rotZ(-0.16) * rotY(0.22) * rotX(radians(uFormA.w)); }
    vec3 BloomDomePoint(float u, float v) {
        // Prolate oval dome: u angle around Y, v 0 base -> 1 crown
        float R = uFormA.x, H = uFormA.y;
        float phi = clamp(v, 0.0, 1.0) * PI * 0.5;
        float rr = R * cos(phi);
        return BloomTilt() * vec3(cos(u) * rr * 1.16, sin(phi) * H - 0.18, sin(u) * rr * 0.92);
    }
    vec3 BloomPetalPoint(float petal, float u, float v, float t) {
        float a = petal * (TAU / 6.0) + 0.25 + sin(t * 0.3 + petal * 1.7) * 0.03;
        float alt = 0.82 + 0.28 * sin(petal * 2.3 + 0.6);
        float len = uFormB.x * (0.85 + 0.15 * alt);
        float r = mix(uFormA.z * 0.78, len, pow(clamp(u, 0.0, 1.0), 0.85));
        float w = uFormB.y * sin(PI * clamp(u * 0.92 + 0.04, 0.0, 1.0));
        float cup = uFormB.z;
        // Sails sweep UP behind the beaded core then flare outward at their tips
        float rise = sin(u * 2.05) * cup * alt * 1.15 - u * u * 0.32;
        float edgeCurl = v * v * w * (0.35 + 0.25 * cup);
        float y = -0.24 + rise + edgeCurl + sin(u * 5.0 - t * 0.8 + petal) * 0.04 * u;
        vec3 radial = vec3(cos(a), 0.0, sin(a));
        vec3 side = vec3(-sin(a), 0.0, cos(a));
        return BloomTilt() * (radial * r + side * (v * w) + vec3(0.0, y + 0.18, 0.0));
    }
    vec3 BloomFountainPoint(float a, float h01, float lane, float t) {
        float R = uFormA.z;
        vec3 base = vec3(cos(a) * R * 1.06, -0.16, sin(a) * R * 0.96);
        float bend = (lane - 0.5) * 0.9 + sin(t * 0.6 + a * 3.0) * 0.15;
        float up = uFormB.w * h01;
        float outR = h01 * (0.40 + 0.40 * lane);
        vec3 p = base + vec3(cos(a) * outR - sin(a) * bend * h01 * h01, up - h01 * h01 * 0.35, sin(a) * outR + cos(a) * bend * h01 * h01);
        return BloomTilt() * p;
    }

    // ── Form 5: Abstract molten curl-silk folds ──────────────────────────────
    vec3 SilkPoint(float sheet, float u, float v, float t) {
        float x = mix(-2.5, 2.3, u);
        float ph = sheet * 2.1;
        float sp = uFormB.y * t;
        float tw = u * uFormA.w + ph + sp * 0.5;
        float cy = uFormA.x * sin(u * uFormA.y + ph - sp) + (u - 0.5) * uFormB.w * 2.0 + (sheet - 1.0) * uFormB.x * 0.5;
        float cz = uFormA.x * 0.8 * cos(u * (uFormA.y * 0.83) + ph * 1.3 - sp * 0.7) + (sheet - 1.0) * uFormB.x;
        float across = (v - 0.5) * uFormA.z * (0.75 + 0.25 * sin(u * PI));
        vec3 p = vec3(x, cy + across * cos(tw), cz + across * sin(tw));
        float edge = pow(abs(v - 0.5) * 2.0, 2.0);
        p += curlFast(p * 0.85 + vec3(ph, t * 0.12, uSeed)) * uFormB.z * (0.15 + edge * 0.85) * 0.35;
        return p;
    }

    // ── Form 6: Aizawa ODE trajectory texture ────────────────────────────────
    vec3 TrajSample(float u01) {
        float fi = fract(u01) * float(uTrajLen - 2);
        return texelFetch(uTrajTex, ivec2(int(fi), 0), 0).xyz;
    }
    vec3 AttractorPoint(float u01, float lane, float radius, float t) {
        vec3 c = TrajSample(u01) * uFormA.x;
        vec3 nxt = TrajSample(u01 + 0.0008) * uFormA.x;
        vec3 dT = nxt - c;
        vec3 T = dot(dT, dT) > 1e-10 ? normalize(dT) : vec3(1.0, 0.0, 0.0);
        vec3 U = normalize(cross(T, vec3(0.0, 1.0, 0.15)) + vec3(1e-5));
        vec3 S = cross(T, U);
        float ang = lane * TAU + u01 * 40.0 * uFormB.x;
        float rad = radius * uFormA.y * (0.35 + 0.9 * uFormA.w);
        c += (U * cos(ang) + S * sin(ang)) * rad;
        c.y += uFormB.w;
        return rotY(t * uFormB.x) * c;
    }

    // ── Form 7: Twin helical silk ribbons ────────────────────────────────────
    vec3 HelixPoint(float sg, float u, float across, float t) {
        float x = (u - 0.5) * uFormA.w;
        float ph = u * uFormA.y * TAU - t * 0.8 * uFormB.w + (sg > 0.0 ? 0.0 : PI);
        float r = uFormA.x;
        vec3 radial = vec3(0.0, cos(ph), sin(ph));
        vec3 tangentUp = vec3(0.0, -sin(ph), cos(ph));
        vec3 p = vec3(x, radial.y * r, radial.z * r) + tangentUp * (across * uFormA.z) + radial * (sin(across * 3.0 + u * 9.0 - t) * 0.04);
        p += curlFast(p * 1.2 + t * 0.1) * uFormB.y * abs(across) * 0.25;
        return rotZ(radians(uFormB.z)) * p;
    }

    // ── Form 8: Inclined accretion disk + polar jets ─────────────────────────
    vec3 DiskPoint(float r, float ang, float height) {
        vec3 p = vec3(cos(ang) * r, height * uFormB.x, sin(ang) * r);
        return rotX(radians(uFormB.y)) * rotZ(-0.12) * p;
    }

    // ── Form 9: (p,q) torus knot centerline + bundle frame ───────────────────
    vec3 KnotCenter(float u) {
        float a = u * TAU;
        float kp = uFormA.x, kq = uFormA.y;
        float rr = uFormA.z + uFormA.w * cos(kq * a);
        return vec3(rr * cos(kp * a), uFormA.w * sin(kq * a), rr * sin(kp * a)) * uFormB.w;
    }
    vec3 KnotPoint(float u, float strand, float t) {
        vec3 c = KnotCenter(u);
        vec3 dK = KnotCenter(u + 0.002) - c;
        vec3 T = dot(dK, dK) > 1e-10 ? normalize(dK) : vec3(1.0, 0.0, 0.0);
        vec3 U = normalize(cross(T, vec3(0.0, 1.0, 0.0)) + vec3(1e-5));
        vec3 S = cross(T, U);
        float ang = strand * TAU + u * uFormB.z + t * 0.25;
        float rad = uFormB.x * (0.35 + 0.65 * hash11(floor(strand * max(1.0, uFormB.y)) + 1.7));
        return c + (U * cos(ang) + S * sin(ang)) * rad;
    }

    // ── Form 10: Beaded core + magnetic dipole L-shell loops ─────────────────
    vec3 FibonacciSphere(float i, float n) {
        float phi = acos(clamp(1.0 - 2.0 * (i + 0.5) / max(n, 1.0), -1.0, 1.0));
        float ga = i * 2.39996323;
        return vec3(cos(ga) * sin(phi), cos(phi), sin(ga) * sin(phi));
    }
    vec3 DipolePoint(float loopF, float u, float t) {
        float a = loopF * TAU + t * uFormB.z * 0.25;
        float L = uFormA.x * 1.15 + mix(0.25, 2.1, hash11(floor(loopF * max(1.0, uFormA.y)) + 2.3)) * uFormB.x * 2.2;
        float theta = mix(0.18, PI - 0.18, u);
        float r = L * sin(theta) * sin(theta) + uFormA.x * 0.4;
        float pulse = 1.0 + sin(u * PI) * sin(t * 1.6 + loopF * TAU) * uFormB.y * 0.08;
        vec3 p = vec3(cos(a) * r * sin(theta), r * cos(theta) * uFormB.w, sin(a) * r * sin(theta)) * pulse;
        return rotZ(radians(uFormA.z)) * p;
    }

    // ── Unified membrane surface (u,v in [0,1]) ──────────────────────────────
    vec3 MembranePos(vec2 uv, out float region) {
        float t = uTime;
        region = 0.0;
        if (uForm == 1) {
            if (uv.y < 0.62) {
                region = 1.0; // closed torso + caudal fan tube
                return KoiTorsoPoint(uv.x, (uv.y / 0.62) * TAU, t);
            } else if (uv.y < 0.78) {
                region = 2.0;
                return KoiFinPoint(0, uv.x, (uv.y - 0.62) / 0.16, 1.0, t);
            } else if (uv.y < 0.89) {
                region = 3.0;
                return KoiFinPoint(1, uv.x, (uv.y - 0.78) / 0.11, 1.0, t);
            }
            region = 3.0;
            return KoiFinPoint(1, uv.x, (uv.y - 0.89) / 0.11, -1.0, t);
        }
        if (uForm == 3) return WavePoint(uv.x, uv.y, t);
        if (uForm == 4) {
            if (uv.y < 0.35) { region = 4.0; return BloomDomePoint(uv.x * TAU, uv.y / 0.35); }
            float petal = floor(uv.x * 6.0);
            region = 5.0 + petal;
            return BloomPetalPoint(petal, fract(uv.x * 6.0), (uv.y - 0.35) / 0.65 * 2.0 - 1.0, t);
        }
        if (uForm == 5) {
            float sheet = floor(uv.y * 3.0);
            region = sheet;
            return SilkPoint(sheet, uv.x, fract(uv.y * 3.0), t);
        }
        if (uForm == 7) {
            float sg = uv.y < 0.5 ? 1.0 : -1.0;
            region = sg > 0.0 ? 1.0 : 2.0;
            return HelixPoint(sg, uv.x, fract(uv.y * 2.0) * 2.0 - 1.0, t);
        }
        if (uForm == 8) {
            float r = mix(uFormA.x, uFormA.y, uv.y);
            region = uv.y;
            return DiskPoint(r, uv.x * TAU + log(r + 0.1) * uFormA.z - t * uFormB.w * 0.3, sin(uv.x * TAU * uFormA.w) * 0.3);
        }
        return vec3(0.0);
    }

    // ── Unified 3D polyline filament (strand in [0,1], u in [0,1]) ───────────
    vec3 FilamentPos(float strand, float u, out float fade) {
        float t = uTime;
        float h1 = hash11(strand * 731.3 + 1.3);
        float h2 = hash11(strand * 397.1 + 7.9);
        fade = 1.0;
        vec3 pos = vec3(0.0);
        if (uForm == 1) {
            float grp = floor(strand * 4.0); // torso flow, tail rays, dorsal rays, pectoral rays
            float r = fract(strand * 4.0);
            if (grp < 0.5) {
                float theta = r * TAU;
                float s = mix(KoiStartS(theta) + 0.01, 0.965, u);
                pos = KoiTorsoPoint(s / max(0.001, 1.0 - KoiStartS(theta)), theta, t);
                fade = sin(u * PI) * 0.75;
            } else if (grp < 1.5) {
                float side = r > 0.5 ? 1.0 : -1.0;
                float theta = side > 0.0 ? mix(0.12, 0.42, fract(r * 2.0)) * PI : mix(1.58, 1.88, fract(r * 2.0)) * PI;
                // Extend tail ray past wrist into trailing lobe tip
                float s = mix(0.24, KoiStartS(theta) * 0.85, u);
                pos = KoiTorsoPoint(s / max(0.001, 1.0 - KoiStartS(theta)), theta, t);
                pos.z += sin(u * 7.0 - t * 1.8 + r * 9.0) * 0.06 * (1.0 - u);
                fade = sin(u * PI * 0.85) * 0.9;
            } else if (grp < 2.5) {
                pos = KoiFinPoint(0, mix(0.08, 0.92, r), u, 1.0, t);
                fade = sin(u * PI * 0.8) * 0.85;
            } else {
                float side = r > 0.5 ? 1.0 : -1.0;
                pos = KoiFinPoint(1, mix(0.15, 0.85, fract(r * 2.0)), u, side, t);
                fade = sin(u * PI * 0.8) * 0.85;
            }
        } else if (uForm == 2) {
            float n = max(2.0, uFormA.x);
            float band = floor(strand * n);
            float within = fract(strand * n);
            bool isPipe = mod(band, 3.0) < 0.5 && within < 0.22;
            float off = isPipe ? 0.0 : (within - 0.5) * uFormA.w * 2.0;
            float ang = mix(uFormB.x, uFormB.y, u) + (h1 - 0.5) * 0.03;
            pos = HaloArcPoint(band, ang, off, t);
            fade = smoothstep(0.0, 0.08, u) * (1.0 - smoothstep(0.90, 1.0, u)) * (isPipe ? 0.55 : 0.35 + 0.65 * h2);
        } else if (uForm == 3) {
            if (strand < 0.85) {
                float uSpan = fract(strand / 0.85);
                float v = u;
                pos = WavePoint(uSpan + (v - 0.5) * 0.03 * uFormB.y, v, t);
                fade = smoothstep(0.02, 0.2, v) * (0.3 + 0.7 * v) * (0.4 + 0.6 * h2);
            } else {
                // Crisp inner white rim + two receding electric-blue outer echo rims (7d01)
                float echo = floor(fract(strand / 0.15) * 3.0);
                float vRim = echo < 0.5 ? 0.996 : 1.0;
                vec3 offE = echo < 0.5 ? vec3(0.0) : (echo < 1.5 ? vec3(0.07, 0.03, 0.0) : vec3(0.15, 0.07, 0.0));
                pos = WavePoint(u, vRim, t) + offE + vec3(0.0, (h1 - 0.5) * 0.018, (h2 - 0.5) * 0.02);
                fade = smoothstep(0.0, 0.08, u) * (1.0 - smoothstep(0.92, 1.0, u)) * (echo < 0.5 ? 1.0 : (echo < 1.5 ? 0.5 : 0.25));
            }
        } else if (uForm == 4) {
            if (strand < 0.70) {
                float a = strand / 0.70 * TAU;
                pos = BloomFountainPoint(a + sin(u * 3.0 + h1 * 6.0) * 0.04 * u, u, h2, t);
                fade = sin(u * PI) * 0.8;
            } else if (strand < 0.95) {
                float petal = floor(h1 * 6.0);
                pos = BloomPetalPoint(petal, u, (h2 * 2.0 - 1.0) * 0.95, t);
                fade = sin(u * PI) * 0.5;
            } else {
                float a = u * TAU;
                float wire = h1 > 0.5 ? 1.0 : -1.0;
                float R = uFormA.z + wire * 0.024;
                pos = BloomTilt() * vec3(cos(a) * R * 1.06, -0.16 + wire * 0.014, sin(a) * R * 0.96);
                fade = 0.38;
            }
        } else if (uForm == 5) {
            float sheet = floor(strand * 3.0);
            float v = fract(strand * 3.0);
            pos = SilkPoint(sheet, u, v, t);
            fade = smoothstep(0.0, 0.08, u) * (1.0 - smoothstep(0.92, 1.0, u)) * (0.4 + 0.6 * h2);
        } else if (uForm == 6) {
            float base = fract(strand * uFormB.y * 0.0137 + h1 * 0.2);
            pos = AttractorPoint(base + u * 0.022, h2, 0.5 + h1 * 0.8, t);
            fade = sin(u * PI) * 0.7;
        } else if (uForm == 7) {
            float sg = strand < 0.45 ? 1.0 : strand < 0.9 ? -1.0 : 0.0;
            if (sg != 0.0) {
                pos = HelixPoint(sg, u, h1 * 2.0 - 1.0, t);
                fade = smoothstep(0.0, 0.06, u) * (1.0 - smoothstep(0.94, 1.0, u));
            } else {
                // One rung per strand: zero piecewise jump connectors
                float rungs = max(1.0, uFormB.x);
                float uRung = (floor(h1 * rungs) + 0.5) / rungs;
                vec3 a = HelixPoint(1.0, uRung, 0.0, t);
                vec3 b = HelixPoint(-1.0, uRung, 0.0, t);
                pos = mix(a, b, u);
                fade = sin(u * PI) * 0.45;
            }
        } else if (uForm == 8) {
            float arm = floor(strand * uFormA.w);
            float sub = fract(strand * uFormA.w);
            float r = mix(uFormA.y, uFormA.x * 1.1, u);
            float ang = arm / uFormA.w * TAU + log(r + 0.08) * uFormA.z - t * uFormB.w / (r + 0.35) + (sub - 0.5) * 0.35;
            pos = DiskPoint(r, ang, (h1 - 0.5) * 0.8);
            fade = sin(u * PI) * (0.4 + 0.6 * h2);
        } else if (uForm == 9) {
            pos = KnotPoint(u, strand, t);
            fade = 0.55 + 0.45 * h2;
        } else if (uForm == 10) {
            pos = DipolePoint(strand, u, t);
            fade = pow(sin(u * PI), 0.5) * (0.4 + 0.6 * h2);
        }
        float edgeW = uForm == 1 ? (0.25 + 0.75 * uFray) : (0.2 + 0.8 * uFray);
        pos = ApplyForces(pos, uCurlStrength > 0.001 ? edgeW : 0.0, strand * 17.0);
        return pos;
    }
`;

// ── Membrane shaders ──────────────────────────────────────────────────────────
const MEMBRANE_VERT = /* glsl */`
    precision highp float;
    ${FORM_GLSL}
    varying vec3 vWorld;
    varying vec3 vNormalW;
    varying vec2 vUv;
    varying float vRegion;
    varying float vViewZ;
    varying float vSeam;
    void main() {
        float region;
        vec3 p0 = MembranePos(uv, region);
        float rU, rV, rUm, rVm;
        vec3 pu  = MembranePos(uv + vec2(0.004, 0.0), rU);
        vec3 pv  = MembranePos(uv + vec2(0.0, 0.004), rV);
        vec3 pum = MembranePos(uv - vec2(0.004, 0.0), rUm);
        vec3 pvm = MembranePos(uv - vec2(0.0, 0.004), rVm);
        // Reject quads straddling disjoint sub-regions (fins, petals, sheets, helix halves)
        float seam = 0.0;
        if (abs(rU - region) > 0.25 || abs(rV - region) > 0.25 || abs(rUm - region) > 0.25 || abs(rVm - region) > 0.25) seam = 1.0;
        if (length(pu - p0) > 0.16 || length(pv - p0) > 0.16 || length(p0 - pum) > 0.16 || length(p0 - pvm) > 0.16) seam = 1.0;
        vec3 du = pu - pum, dv = pv - pvm;
        if (length(du) < 1e-6) du = pu - p0;
        if (length(dv) < 1e-6) dv = pv - p0;
        vec3 n = normalize(cross(du, dv) + vec3(1e-7));
        vWorld = p0;
        vNormalW = n;
        vUv = uv;
        vRegion = region;
        vSeam = seam;
        vec4 mv = modelViewMatrix * vec4(p0, 1.0);
        vViewZ = -mv.z;
        gl_Position = projectionMatrix * mv;
    }
`;

const MEMBRANE_FRAG = /* glsl */`
    precision highp float;
    uniform float uTime;
    uniform float uMembOpacity;
    uniform float uFocusDist;
    uniform float uAperture;
    uniform float uOpacity;
    uniform int   uForm;
    uniform vec3  uCol0;
    uniform vec3  uCol1;
    uniform vec3  uCol2;
    uniform vec3  uCol3;
    varying vec3 vWorld;
    varying vec3 vNormalW;
    varying vec2 vUv;
    varying float vRegion;
    varying float vViewZ;
    varying float vSeam;

    float grainHash(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * 0.1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
    }
    float bandFade(float x, float e0, float e1) {
        return smoothstep(0.0, e0, x) * (1.0 - smoothstep(1.0 - e1, 1.0, x));
    }

    void main() {
        if (uMembOpacity <= 0.002 || vSeam > 0.5) discard;
        vec3 N = normalize(vNormalW);
        vec3 V = normalize(cameraPosition - vWorld);
        float ndv = abs(dot(N, V));
        float fres = pow(1.0 - ndv, 2.2);

        vec3 L = normalize(vec3(-0.45, 0.75, 0.55));
        float diff = 0.30 + 0.70 * abs(dot(N, L));

        float m = 0.5 + 0.5 * sin(vWorld.x * 2.3 + vWorld.y * 3.1 + sin(vWorld.z * 2.7 + vUv.x * 6.0) * 1.4 - uTime * 0.12);
        float border = bandFade(vUv.x, 0.04, 0.04) * bandFade(vUv.y, 0.04, 0.05);
        float partGain = 1.0;

        if (uForm == 1) {
            if (vRegion < 1.5) {
                // Jewel-toned koi marble: cobalt/violet back, amber-gold flanks & belly, dark silk gaps
                float ang = vUv.y / 0.62 * 6.2831853;
                float lat = sin(ang);
                float vert = cos(ang);
                float swirl = sin(vUv.x * 14.0 + sin(ang * 3.0 + vUv.x * 6.0) * 1.7 + lat * 2.4);
                float veins = 0.5 + 0.5 * sin(vUv.x * 38.0 + swirl * 2.5 + ang * 2.0);
                m = clamp(0.50 - vert * 0.30 + swirl * 0.30 + veins * 0.12, 0.0, 1.0);
                border = smoothstep(0.0, 0.04, vUv.x) * (1.0 - smoothstep(0.96, 1.0, vUv.x));
            } else if (vRegion < 2.5) {
                float w = (vUv.y - 0.62) / 0.16;
                float u = vUv.x;
                m = clamp(0.25 + u * 0.45 + w * 0.25, 0.0, 1.0);
                border = bandFade(u, 0.08, 0.08) * (1.0 - smoothstep(0.35, 1.0, w));
                partGain = 0.85;
            } else {
                float w = vRegion < 2.9 ? (vUv.y - 0.78) / 0.11 : (vUv.y - 0.89) / 0.11;
                m = clamp(0.15 + vUv.x * 0.35 + w * 0.45, 0.0, 1.0);
                border = bandFade(vUv.x, 0.10, 0.10) * (1.0 - smoothstep(0.40, 1.0, w));
                partGain = 0.85;
            }
        } else if (uForm == 3) {
            m = smoothstep(0.20, 1.0, vUv.y);
            // Feather open-water run-up & both crest ends: no flat trapezoid at v=0
            border = bandFade(vUv.x, 0.14, 0.14) * smoothstep(0.0, 0.28, vUv.y);
            partGain = 0.55 + 0.45 * vUv.y;
        } else if (uForm == 4) {
            if (vRegion < 4.5) {
                m = 0.65;
                partGain = 0.12; // beads carry the core; membrane only fills micro-gaps
                border = smoothstep(0.0, 0.25, vUv.y / 0.35);
            } else {
                float pu = fract(vUv.x * 6.0);
                float tip = (vUv.y - 0.35) / 0.65;
                m = clamp(0.05 + pu * 0.85, 0.0, 1.0);
                border = bandFade(pu, 0.16, 0.16) * (1.0 - smoothstep(0.72, 1.0, tip)) * smoothstep(0.0, 0.08, tip);
                partGain = 0.80;
            }
        } else if (uForm == 5) {
            float sv = fract(vUv.y * 3.0);
            border = bandFade(vUv.x, 0.08, 0.08) * bandFade(sv, 0.12, 0.12);
            partGain = 0.9;
        } else if (uForm == 7) {
            float hv = fract(vUv.y * 2.0);
            border = bandFade(vUv.x, 0.08, 0.08) * bandFade(hv, 0.14, 0.14);
            partGain = 0.85;
        } else if (uForm == 8) {
            border = smoothstep(0.0, 0.10, vUv.y) * (1.0 - smoothstep(0.55, 1.0, vUv.y));
            m = vUv.y;
            partGain = 0.55;
        }

        vec3 c = m < 0.5 ? mix(uCol0, uCol1, m * 2.0) : mix(uCol1, uCol2, (m - 0.5) * 2.0);
        // Dark translucent silk body + saturated Fresnel edge (no white plastic wash)
        vec3 col = c * (0.14 + 0.34 * diff) + mix(c, uCol3, 0.25) * fres * 0.70;

        float stipple = grainHash(floor(vUv * vec2(560.0, 340.0)));
        float grainMask = smoothstep(0.38, 1.0, stipple);
        float alpha = uMembOpacity * uOpacity * partGain * border * (0.10 + 0.42 * fres + 0.22 * grainMask);

        float coc = clamp(abs(vViewZ - uFocusDist) * uAperture / max(vViewZ, 0.5), 0.0, 1.0);
        alpha *= mix(1.0, 0.6, coc);
        if (alpha < 0.004) discard;
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.65));
    }
`;

// ── 3D Polyline filament shaders ──────────────────────────────────────────────
const FILAMENT_VERT = /* glsl */`
    precision highp float;
    attribute vec4 aSeg; // strand, u, endFadeHint, strandHash
    ${FORM_GLSL}
    uniform float uFocusDist;
    uniform float uAperture;
    varying vec3 vCol;
    varying float vAlpha;
    void main() {
        float fade;
        vec3 p0 = FilamentPos(aSeg.x, aSeg.y, fade);
        vec4 mv = modelViewMatrix * vec4(p0, 1.0);
        float viewZ = max(0.1, -mv.z);
        float coc = abs(viewZ - uFocusDist) * uAperture / viewZ;
        float focusSharp = exp(-coc * coc * 2.2);
        float depth01 = clamp((viewZ - (uFocusDist - 2.5)) / 5.0, 0.0, 1.0);
        float m = fract(aSeg.w * 1.7 + aSeg.y * 0.65 + sin(p0.x * 1.4 + p0.y * 2.0) * 0.2);
        vCol = RampColor(m, aSeg.y, depth01, aSeg.w, 0.5) * (0.75 + 0.5 * focusSharp);
        vAlpha = fade * mix(0.14, 1.0, focusSharp);
        gl_Position = projectionMatrix * mv;
    }
`;

const FILAMENT_FRAG = /* glsl */`
    precision highp float;
    uniform float uLineOpacity;
    uniform float uOpacity;
    uniform float uLineGain;
    varying vec3 vCol;
    varying float vAlpha;
    void main() {
        float a = vAlpha * uLineOpacity * uOpacity * uLineGain;
        if (a < 0.003) discard;
        gl_FragColor = vec4(vCol * a, a);
    }
`;

// ── 3D Particle shaders with view-space CoC DOF & oriented comet sprites ──────
const PARTICLE_VERT = /* glsl */`
    precision highp float;
    attribute vec4 aSeed;
    attribute float aIndex;
    ${FORM_GLSL}
    uniform float uPointSize;
    uniform float uStretch;
    uniform float uSparkle;
    uniform float uBokehBias;
    uniform float uFocusDist;
    uniform float uAperture;
    uniform float uViewportH;
    uniform float uPixelRatio;
    uniform float uFovScale; // viewportH_px / (2 * tan(fov/2))
    uniform float uDensityNorm;

    varying vec3  vCol;
    varying float vAlpha;
    varying vec2  vDir2;
    varying float vStretch;
    varying float vOrb;

    vec3 ParticleBase(vec4 sd, float idx, out vec3 tangent, out float life, out float lateral, out float speed01, out float kindTag) {
        float t = uTime;
        vec3 pos = vec3(0.0);
        tangent = vec3(1.0, 0.0, 0.0);
        life = fract(sd.x + t * 0.05);
        lateral = sd.y;
        speed01 = sd.z;
        kindTag = sd.w;

        if (uForm == 1) {
            if (sd.w < 0.68) {
                // Area-weighted torso grain (head -> tail advection)
                float s = pow(fract(sd.x + t * 0.012 * (0.5 + sd.z)), 0.72);
                float theta = sd.y * TAU;
                pos = KoiTorsoPoint(s, theta, t);
                vec3 p2 = KoiTorsoPoint(min(s + 0.01, 1.0), theta, t);
                tangent = normalize(p2 - pos + vec3(1e-5));
                life = smoothstep(0.0, 0.05, s) * (1.0 - smoothstep(0.94, 0.995, s));
                lateral = cos(theta) * 0.5 + 0.5;
                kindTag = 0.0;
            } else if (sd.w < 0.88) {
                // Fin-ray comet beads (tail, dorsal, pectorals)
                float u = fract(sd.x + t * (0.06 + 0.06 * sd.z));
                float grp = floor(sd.y * 3.0);
                float r = fract(sd.y * 3.0);
                if (grp < 0.5) {
                    float side = r > 0.5 ? 1.0 : -1.0;
                    float theta = side > 0.0 ? mix(0.10, 0.44, fract(r * 2.0)) * PI : mix(1.56, 1.90, fract(r * 2.0)) * PI;
                    float s = mix(0.24, 0.0, u);
                    pos = KoiTorsoPoint(max(0.0, s) / max(0.001, 1.0 - KoiStartS(theta)), theta, t);
                    pos.z += sin(u * 7.0 - t * 1.8 + r * 9.0) * 0.08 * u;
                    life = sin(u * PI);
                    lateral = side > 0.0 ? 0.15 : 0.85;
                } else if (grp < 1.5) {
                    pos = KoiFinPoint(0, r, u, 1.0, t);
                    life = sin(u * PI);
                    lateral = 0.7;
                } else {
                    float side = r > 0.5 ? 1.0 : -1.0;
                    pos = KoiFinPoint(1, fract(r * 2.0), u, side, t);
                    life = sin(u * PI);
                    lateral = side > 0.0 ? 0.2 : 0.5;
                }
                tangent = vec3(-1.0, 0.1 * sin(r * 6.0), 0.2 * cos(r * 6.0));
                kindTag = 1.0;
            } else {
                // Detached 3D wake dust & bokeh around fish
                float s = sd.y;
                vec3 C, T, U, S; KoiFrame3(s, t, C, T, U, S);
                vec3 rnd = hash33(vec3(idx, sd.z * 91.0, uSeed)) - 0.5;
                pos = C + rnd * vec3(0.9, 1.3, 1.3) + T * (-life * 0.6 + 0.2);
                tangent = -T;
                life = sin(life * PI) * 0.7;
                kindTag = 2.0;
            }
        } else if (uForm == 2) {
            float n = max(2.0, uFormA.x);
            float band = floor(sd.x * n);
            float isPipe = mod(band, 3.0) < 0.5 ? 1.0 : 0.0;
            float off = (hash11(idx * 0.37) - 0.5) * uFormA.w * (isPipe > 0.5 ? 1.4 : 1.9);
            float sp = 0.018 + 0.035 * hash11(band * 5.1 + 1.0);
            float a = mix(uFormB.x, uFormB.y, fract(sd.y + t * sp));
            pos = HaloArcPoint(band, a, off, t);
            vec3 p2 = HaloArcPoint(band, a + 0.01, off, t);
            tangent = normalize(p2 - pos);
            float u = (a - uFormB.x) / max(0.1, uFormB.y - uFormB.x);
            life = smoothstep(0.0, 0.08, u) * (1.0 - smoothstep(0.9, 1.0, u));
            lateral = band / max(1.0, n - 1.0);
            kindTag = isPipe > 0.5 && sd.w > 0.93 ? 3.0 : 0.0;
        } else if (uForm == 3) {
            if (sd.w < 0.66) {
                // Combed grains running up face & over lip
                float u = fract(sd.x + t * (0.07 + 0.08 * sd.z));
                float span = sd.y;
                pos = WavePoint(span, u, t);
                tangent = normalize(WavePoint(span, min(1.0, u + 0.015), t) - pos + vec3(1e-5));
                life = smoothstep(0.0, 0.12, u) * (0.35 + 0.65 * u);
                lateral = span;
                kindTag = 0.0;
            } else if (sd.w < 0.90) {
                // Ballistic 3D spray ejected off curling lip
                float age = fract(sd.x + t * (0.18 + 0.12 * sd.z));
                float span = sd.y;
                vec3 lip = WaveLipPoint(span, t - age * 1.4);
                vec3 rnd = hash33(vec3(idx * 0.17, sd.z * 13.0, 4.2)) - 0.5;
                vec3 vel = vec3(0.9 + rnd.x * 0.8, 0.75 + rnd.y * 0.7, rnd.z * 0.9) * uFormB.z;
                pos = lip + vel * age * 0.9 + vec3(0.0, -1.5 * age * age * 0.5, 0.0);
                tangent = normalize(vel + vec3(0.0, -1.5 * age, 0.0));
                life = (1.0 - age) * (1.0 - age);
                lateral = 0.9;
                kindTag = 1.0;
            } else {
                // Glitter eddies suspended inside barrel
                float age = fract(sd.x + t * 0.06);
                float span = sd.y;
                vec3 lip = WaveLipPoint(span, t);
                pos = lip + (hash33(vec3(idx, 2.0, sd.z)) - 0.5) * vec3(0.9, 0.7, 0.6) + vec3(-0.25, -0.1, 0.0);
                life = sin(age * PI) * 0.8;
                lateral = 0.75;
                kindTag = 2.0;
            }
        } else if (uForm == 4) {
            if (sd.w < 0.085) {
                // Discrete Fibonacci bead lattice on prolate 3D core (~1–5 grains per bead site)
                float i = floor(hash11(idx * 0.731 + 0.17) * 1800.0);
                float u = (i + 0.5) / 1800.0;
                float phi = acos(1.0 - u);
                float ga = i * 2.39996323;
                vec3 local = vec3(cos(ga) * sin(phi) * uFormA.x * 1.16, cos(phi) * uFormA.y - 0.18, sin(ga) * sin(phi) * uFormA.x * 0.92);
                pos = BloomTilt() * local;
                life = 0.55 + 0.30 * sin(t * 1.4 + i * 0.11);
                lateral = 0.35 + u * 0.65;
                kindTag = 4.0;
            } else if (sd.w < 0.094) {
                // 48 luminous ring pearls seated on the double wire
                float i = floor(hash11(idx * 0.517 + 3.1) * 48.0);
                float a = (i + 0.5) / 48.0 * TAU;
                pos = BloomTilt() * vec3(cos(a) * uFormA.z * 1.06, -0.16, sin(a) * uFormA.z * 0.96);
                life = 0.85 + 0.15 * sin(t * 2.0 + i);
                lateral = 0.25;
                kindTag = 5.0;
            } else if (sd.w < 0.78) {
                float age = fract(sd.x + t * (0.09 + 0.10 * sd.z));
                float a = sd.y * TAU;
                float lane = hash11(floor(sd.y * 90.0) + 1.1);
                pos = BloomFountainPoint(a, age, lane, t);
                tangent = normalize(BloomFountainPoint(a, min(1.0, age + 0.02), lane, t) - pos + vec3(1e-5));
                life = sin(age * PI);
                lateral = age;
                kindTag = 1.0;
            } else {
                float petal = floor(sd.y * 6.0);
                pos = BloomPetalPoint(petal, sd.x, hash11(idx) * 2.0 - 1.0, t);
                if (sd.w > 0.975) pos += (hash33(vec3(idx, 3.0, sd.z)) - 0.5) * 1.3;
                life = 0.55 + 0.35 * sin(t + idx);
                lateral = sd.x;
                kindTag = sd.w > 0.975 ? 3.0 : 0.0;
            }
        } else if (uForm == 5) {
            float sheet = floor(sd.w * 3.0);
            float u = fract(sd.x + t * 0.02 * (0.5 + sd.z));
            float v = sd.y;
            pos = SilkPoint(sheet, u, v, t);
            tangent = normalize(SilkPoint(sheet, min(1.0, u + 0.01), v, t) - pos + vec3(1e-5));
            life = smoothstep(0.0, 0.06, u) * (1.0 - smoothstep(0.94, 1.0, u));
            lateral = v;
            kindTag = sd.z > 0.9 ? 2.0 : 0.0;
        } else if (uForm == 6) {
            float beads = max(1.0, uFormA.z);
            float bead = floor(sd.z * beads);
            float base = fract(sd.x + t * 0.022 - bead * 0.0018);
            float lane = sd.y;
            pos = AttractorPoint(base, lane, 0.4 + hash11(idx) * 1.2, t);
            tangent = normalize(AttractorPoint(base + 0.002, lane, 0.4, t) - AttractorPoint(base - 0.002, lane, 0.4, t) + vec3(1e-5));
            life = (1.0 - bead / beads) * (0.65 + 0.35 * sin(base * TAU * 3.0 + t));
            lateral = fract(base * 3.0 + lane * 0.3);
            kindTag = bead > 0.5 ? 1.0 : 0.0;
        } else if (uForm == 7) {
            float sg = sd.z > 0.5 ? 1.0 : -1.0;
            float u = fract(sd.x + t * 0.025 * (0.5 + sd.y));
            float across = sd.y * 2.0 - 1.0;
            if (sd.w > 0.88) {
                float uR = floor(u * max(1.0, uFormB.x)) / max(1.0, uFormB.x);
                pos = mix(HelixPoint(1.0, uR, 0.0, t), HelixPoint(-1.0, uR, 0.0, t), fract(sd.y * 7.0 + t * 0.2));
                life = 0.7;
            } else {
                pos = HelixPoint(sg, u, across, t);
                tangent = normalize(HelixPoint(sg, min(1.0, u + 0.01), across, t) - pos + vec3(1e-5));
                life = smoothstep(0.0, 0.05, u) * (1.0 - smoothstep(0.95, 1.0, u));
            }
            lateral = sg > 0.0 ? 0.15 + across * 0.1 : 0.65 + across * 0.15;
            kindTag = sd.w > 0.96 ? 3.0 : 0.0;
        } else if (uForm == 8) {
            if (sd.w < 0.86) {
                float u = fract(sd.x + t * 0.035 * (0.5 + sd.z));
                float r = mix(uFormA.y, uFormA.x, pow(u, 0.8));
                float arm = floor(sd.y * uFormA.w);
                float ang = arm / uFormA.w * TAU + log(r + 0.08) * uFormA.z - t * uFormB.w / (r + 0.3) + (hash11(idx) - 0.5) * 0.4;
                pos = DiskPoint(r, ang, (hash11(idx * 1.3) - 0.5) * 1.6);
                tangent = rotX(radians(uFormB.y)) * rotZ(-0.12) * normalize(vec3(-sin(ang), 0.0, cos(ang)));
                life = sin(u * PI);
                lateral = u;
            } else {
                float u = fract(sd.x + t * 0.15);
                float sg = sd.y > 0.5 ? 1.0 : -1.0;
                float a = sd.z * TAU + t;
                vec3 jp = vec3(cos(a) * u * 0.14, sg * u * uFormB.z, sin(a) * u * 0.14);
                pos = rotX(radians(uFormB.y)) * jp;
                tangent = vec3(0.0, sg, 0.0);
                life = sin(u * PI) * step(0.05, uFormB.z);
                lateral = 0.85;
            }
            kindTag = sd.w > 0.95 ? 3.0 : 0.0;
        } else if (uForm == 9) {
            float u = fract(sd.x + t * (0.025 + 0.03 * sd.z));
            pos = KnotPoint(u, sd.y, t);
            tangent = normalize(KnotPoint(u + 0.005, sd.y, t) - pos + vec3(1e-5));
            life = 0.55 + 0.45 * sin(u * TAU * 3.0 + t);
            lateral = fract(u * 2.0 + sd.y);
            kindTag = sd.w > 0.80 ? 3.0 : 0.0;
        } else if (uForm == 10) {
            if (sd.w < 0.07 * uFormA.w) {
                vec3 dir = FibonacciSphere(floor(hash11(idx * 0.613) * 1400.0), 1400.0);
                pos = dir * uFormA.x * (1.0 + sin(t * 1.8 + sd.y * 9.0) * uFormB.y * 0.05);
                life = 0.6 + 0.4 * sin(t * 2.0 + sd.x * 30.0);
                lateral = dir.y * 0.5 + 0.5;
                kindTag = 4.0;
            } else {
                float u = fract(sd.x + t * (0.04 + 0.06 * sd.z));
                pos = DipolePoint(sd.y, u, t);
                tangent = normalize(DipolePoint(sd.y, min(1.0, u + 0.01), t) - pos + vec3(1e-5));
                life = pow(sin(u * PI), 0.6);
                lateral = u;
                kindTag = sd.w > 0.92 ? 3.0 : 0.0;
            }
        }
        return pos;
    }

    void main() {
        vec3 tangent; float life; float lateral; float speed01; float kindTag;
        vec3 pos = ParticleBase(aSeed, aIndex, tangent, life, lateral, speed01, kindTag);
        float frayW = kindTag > 1.5 ? 1.0 : (kindTag > 0.5 ? 0.65 : 0.25) * (0.3 + 0.7 * uFray);
        pos = ApplyForces(pos, frayW, aSeed.y * 23.0);

        vec4 mv = modelViewMatrix * vec4(pos, 1.0);
        float viewZ = max(0.15, -mv.z);
        vec3 tv = normalize((modelViewMatrix * vec4(tangent, 0.0)).xyz + vec3(1e-5));
        vDir2 = normalize(tv.xy + vec2(1e-4, 0.0));

        // True circle of confusion (pixels) from thin-lens defocus around uFocusDist
        float cocWorld = abs(viewZ - uFocusDist) * uAperture * 0.11 / viewZ;
        float cocPx = cocWorld * uFovScale * uBokehBias;
        float basePx = uPointSize * (1.15 + 0.9 * hash11(aIndex * 0.71)) * (uFovScale / max(viewZ, 0.5)) * 0.016;
        basePx = max(basePx, 1.05 * uPixelRatio);

        float isSparkle = step(1.0 - uSparkle * 0.18, hash11(aIndex * 1.93 + 4.0));
        float forceOrb = kindTag > 2.5 && kindTag < 3.5 ? 1.0 : (kindTag > 1.5 && kindTag < 2.5 ? 0.35 : 0.0);
        float orb = clamp(max(smoothstep(2.2, 7.0, cocPx), forceOrb * uBokehBias * 0.6), 0.0, 1.0);
        vOrb = orb;

        float sizePx = mix(max(basePx * (1.0 + isSparkle * 0.9), cocPx * 0.6), max(cocPx, basePx * 2.2 + 6.0 * uBokehBias), orb);
        // Energy conservation: wider CoC discs spread the same radiant energy
        float energy = 1.0 / (1.0 + pow(sizePx / max(basePx, 1.0), 1.35) * 0.28);
        float depth01 = clamp((viewZ - (uFocusDist - 2.6)) / 5.2, 0.0, 1.0);
        float m = fract(sin(pos.x * 2.1 + pos.y * 2.9 + pos.z * 1.7 + aSeed.y * 6.0) * 0.5 + 0.5 + lateral * 0.35);
        if (uForm == 1 && kindTag < 0.5) {
            // Rich koi gold/cobalt/violet marbling on torso grain with dark silk gaps
            float marblePatch = 0.5 + 0.5 * sin(pos.x * 7.5 + sin(pos.y * 9.0 + pos.z * 6.0) * 2.2);
            m = clamp((1.0 - lateral) * 0.42 + marblePatch * 0.48 + m * 0.10, 0.0, 1.0);
        }
        vec3 col = RampColor(m, life, depth01, lateral, speed01);
        float beadBoost = 1.0;
        if (kindTag > 3.5 && kindTag < 4.5) {
            // Discrete core lattice bead: luminous cyan-emerald jewel with dark inter-bead gaps
            col = mix(uCol1, uCol0, fract(aSeed.z * 3.7) * 0.55) * 1.35 + uCol2 * 0.18;
            sizePx = max(sizePx, 2.5 * uPixelRatio * uPointSize);
            energy = 1.0;
            beadBoost = 2.4;
        } else if (kindTag > 4.5) {
            // Ring pearl: crisp mint-white point on the double wire
            col = mix(uCol2, vec3(0.85, 1.0, 0.92), 0.30) * 1.2;
            sizePx = max(sizePx, 2.6 * uPixelRatio * uPointSize);
            energy = 1.0;
            beadBoost = 1.6;
        } else if (kindTag > 2.5 && kindTag < 3.5) {
            // Sparse on-arc / floating bokeh disc: crisp icy disc like f99a fiber-optic bokeh
            col = mix(col, vec3(0.88, 0.98, 1.0), 0.45);
            beadBoost = uForm == 2 ? 1.7 : 1.15;
        } else if (uForm == 1 && kindTag < 0.5) {
            // Prevent peduncle / flank additive hot-band; preserve amber vs cobalt marble
            beadBoost = 0.42;
        } else if (uForm == 6) {
            beadBoost = kindTag > 0.5 ? 1.5 : 2.0;
        }
        col *= 1.0 + isSparkle * 0.55;

        vCol = col;
        vAlpha = life * energy * beadBoost * mix(1.0, 0.62, orb) * (kindTag > 1.5 && kindTag < 2.5 ? 0.55 : 1.0);
        vStretch = mix(uStretch * (kindTag > 0.5 && kindTag < 1.5 ? 1.35 : 1.0), 1.0, max(orb, isSparkle * 0.8));

        gl_PointSize = clamp(sizePx * vStretch, 1.0, 110.0 * uPixelRatio);
        gl_Position = projectionMatrix * mv;
    }
`;

const PARTICLE_FRAG = /* glsl */`
    precision highp float;
    uniform float uOpacity;
    uniform float uDensityNorm;
    varying vec3  vCol;
    varying float vAlpha;
    varying vec2  vDir2;
    varying float vStretch;
    varying float vOrb;

    void main() {
        vec2 uv = gl_PointCoord - 0.5;
        float a;
        if (vOrb > 0.55) {
            float r = length(uv) * 2.0;
            if (r > 1.0) discard;
            float disc = 1.0 - smoothstep(0.74, 1.0, r);
            float rim = smoothstep(0.60, 0.90, r) * (1.0 - smoothstep(0.90, 1.0, r));
            a = (disc * 0.55 + rim * 0.40) * vAlpha * vOrb;
        } else {
            vec2 d = normalize(vDir2 + vec2(1e-5));
            vec2 n = vec2(-d.y, d.x);
            float along = dot(uv, d);
            float across = dot(uv, n) * max(1.0, vStretch);
            float g = exp(-(along * along * 17.0 + across * across * 22.0));
            float core = exp(-(along * along * 42.0 + across * across * 64.0));
            a = (g * 0.60 + core * 0.34) * vAlpha;
        }
        a *= uOpacity * uDensityNorm;
        if (a < 0.0025) discard;
        gl_FragColor = vec4(vCol * a, a);
    }
`;

// ── Fullscreen background & veiling-glare post shaders ────────────────────────
const QUAD_VERT = /* glsl */`
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const BG_FRAG = /* glsl */`
    precision highp float;
    varying vec2 vUv;
    uniform vec3 uBgColor;
    uniform vec3 uHazeColor;
    uniform float uHazeDensity;
    uniform float uTime;
    uniform float uAspect;
    void main() {
        vec2 p = (vUv - 0.5) * vec2(uAspect, 1.0) * 2.0;
        float g1 = exp(-dot(p - vec2(-0.25 + sin(uTime * 0.1) * 0.08, 0.05), p - vec2(-0.25, 0.05)) * 0.85);
        float g2 = exp(-dot(p - vec2(0.55, -0.25), p - vec2(0.55, -0.25)) * 1.6);
        vec3 col = uBgColor + uHazeColor * (g1 * 0.55 + g2 * 0.22) * uHazeDensity;
        gl_FragColor = vec4(col, 1.0);
    }
`;

const PREFILTER_FRAG = /* glsl */`
    precision highp float;
    varying vec2 vUv;
    uniform sampler2D tSrc;
    uniform float uThreshold;
    void main() {
        vec3 c = texture2D(tSrc, vUv).rgb;
        float br = max(c.r, max(c.g, c.b));
        float knee = uThreshold * 0.5 + 1e-4;
        float soft = clamp(br - uThreshold + knee, 0.0, 2.0 * knee);
        soft = soft * soft / (4.0 * knee);
        float w = max(soft, br - uThreshold) / max(br, 1e-4);
        gl_FragColor = vec4(c * w, 1.0);
    }
`;

const BLUR_FRAG = /* glsl */`
    precision highp float;
    varying vec2 vUv;
    uniform sampler2D tSrc;
    uniform vec2 uStep;
    void main() {
        vec3 c = texture2D(tSrc, vUv).rgb * 0.227027;
        c += (texture2D(tSrc, vUv + uStep * 1.384615).rgb + texture2D(tSrc, vUv - uStep * 1.384615).rgb) * 0.316216;
        c += (texture2D(tSrc, vUv + uStep * 3.230769).rgb + texture2D(tSrc, vUv - uStep * 3.230769).rgb) * 0.070270;
        gl_FragColor = vec4(c, 1.0);
    }
`;

const COMPOSITE_FRAG = /* glsl */`
    precision highp float;
    varying vec2 vUv;
    uniform sampler2D tScene;
    uniform sampler2D tGlareA;
    uniform sampler2D tGlareB;
    uniform float uGlareStrength;
    uniform float uExposure;
    uniform float uVignette;
    uniform float uGrain;
    uniform float uChroma;
    uniform float uTime;
    uniform float uAspect;

    vec3 aces(vec3 x) {
        return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
    }
    float gHash(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * 0.1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
    }
    void main() {
        vec2 q = vUv - 0.5;
        vec2 ca = q * dot(q, q) * 0.012 * uChroma;
        vec3 scene;
        scene.r = texture2D(tScene, vUv + ca).r;
        scene.g = texture2D(tScene, vUv).g;
        scene.b = texture2D(tScene, vUv - ca).b;
        vec3 glare = texture2D(tGlareA, vUv).rgb * 0.65 + texture2D(tGlareB, vUv).rgb * 0.75;
        vec3 col = (scene + glare * uGlareStrength) * uExposure;
        float vig = 1.0 - dot(q * vec2(uAspect * 0.7, 1.0), q * vec2(uAspect * 0.7, 1.0)) * uVignette * 1.4;
        col *= max(0.2, vig);
        col = aces(col);
        col = pow(col, vec3(1.0 / 2.2));
        col += (gHash(gl_FragCoord.xy + fract(uTime * 13.7) * 91.0) - 0.5) * uGrain;
        gl_FragColor = vec4(col, 1.0);
    }
`;

function BuildAizawaTexture(length = 16384) {
    const a = 0.95, b = 0.7, c = 0.6, d = 3.5, e = 0.25, f = 0.1;
    let x = 0.1, y = 0.0, z = 0.0;
    const dt = 0.008;
    const step = () => {
        const dx = (z - b) * x - d * y;
        const dy = d * x + (z - b) * y;
        const dz = c + a * z - (z * z * z) / 3.0 - (x * x + y * y) * (1.0 + e * z) + f * z * x * x * x;
        // RK2 midpoint for smooth long-run stability
        const mx = x + dx * dt * 0.5, my = y + dy * dt * 0.5, mz = z + dz * dt * 0.5;
        x += ((mz - b) * mx - d * my) * dt;
        y += (d * mx + (mz - b) * my) * dt;
        z += (c + a * mz - (mz * mz * mz) / 3.0 - (mx * mx + my * my) * (1.0 + e * mz) + f * mz * mx * mx * mx) * dt;
    };
    for (let i = 0; i < 2500; i++) step();
    const raw = new Float32Array(length * 4);
    let cx = 0, cy = 0, cz = 0;
    const pts = new Float32Array(length * 3);
    for (let i = 0; i < length; i++) {
        step(); step();
        pts[i * 3] = x; pts[i * 3 + 1] = z - 0.62; pts[i * 3 + 2] = y;
        cx += x; cy += z - 0.62; cz += y;
    }
    cx /= length; cy /= length; cz /= length;
    for (let i = 0; i < length; i++) {
        raw[i * 4] = pts[i * 3] - cx;
        raw[i * 4 + 1] = pts[i * 3 + 1] - cy;
        raw[i * 4 + 2] = pts[i * 3 + 2] - cz;
        raw[i * 4 + 3] = 1.0;
    }
    const tex = new THREE.DataTexture(raw, length, 1, THREE.RGBAFormat, THREE.FloatType);
    tex.minFilter = THREE.NearestFilter;
    tex.magFilter = THREE.NearestFilter;
    tex.wrapS = THREE.RepeatWrapping;
    tex.needsUpdate = true;
    return { tex, length };
}

function MakeFullscreen(mat) {
    const geo = new THREE.PlaneGeometry(2, 2);
    const m = new THREE.Mesh(geo, mat);
    m.frustumCulled = false;
    const sc = new THREE.Scene();
    sc.add(m);
    return { scene: sc, material: mat, geometry: geo };
}

export class XParticle3DEngine {
    constructor(canvas, { maxParticlesGpu = 260000, maxParticlesSoftware = 42000, maxLinesGpu = 900, maxLinesSoftware = 320, segmentsPerLine = 96 } = {}) {
        this.canvas = canvas;
        this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, depth: true, stencil: false, powerPreference: "high-performance" });
        this.renderer.autoClear = false;
        this.renderer.setClearColor(0x04070d, 1);

        let rname = "";
        try {
            const gl = this.renderer.getContext();
            const ext = gl.getExtension("WEBGL_debug_renderer_info");
            rname = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "";
        } catch { /* optional */ }
        this.software = /swiftshader|llvmpipe|software/i.test(rname);
        this.rendererName = rname || (this.software ? "Software WebGL2" : "GPU WebGL2");
        this.maxParticles = this.software ? maxParticlesSoftware : maxParticlesGpu;
        this.maxLines = this.software ? maxLinesSoftware : maxLinesGpu;
        this.segmentsPerLine = this.software ? Math.min(56, segmentsPerLine) : segmentsPerLine;
        this.renderScale = this.software ? 0.6 : Math.min(window.devicePixelRatio || 1, 1.0);
        this.userScale = 1.0;

        const canHalf = this.renderer.extensions.has("EXT_color_buffer_float") || this.renderer.extensions.has("EXT_color_buffer_half_float");
        this.rtType = canHalf ? THREE.HalfFloatType : THREE.UnsignedByteType;

        this.camera = new THREE.PerspectiveCamera(38, 16 / 9, 0.05, 60);
        this.camGoal = { ...CAM_REF.koi };
        this.camNow = { ...CAM_REF.koi };
        this.preset = NormalizePreset(XParticle3DPresets[0]);
        this.simTime = 18.0;
        this.playing = true;
        this.showGizmos = false;
        this.stats = { drawCalls: 0, points: 0, lineSegments: 0 };

        const traj = BuildAizawaTexture(this.software ? 8192 : 16384);
        this.trajTex = traj.tex;

        this.uniforms = {
            uForm: { value: 1 },
            uTime: { value: this.simTime },
            uSeed: { value: 1.0 },
            uFormA: { value: new THREE.Vector4() },
            uFormB: { value: new THREE.Vector4() },
            uCurlScale: { value: 1.1 },
            uCurlStrength: { value: 0.12 },
            uCurlSpeed: { value: 0.25 },
            uVortex: { value: 0.0 },
            uFray: { value: 0.5 },
            uCol0: { value: new THREE.Color() },
            uCol1: { value: new THREE.Color() },
            uCol2: { value: new THREE.Color() },
            uCol3: { value: new THREE.Color() },
            uHueShift: { value: 0.0 },
            uIrid: { value: 0.25 },
            uRampMode: { value: 0 },
            uTrajTex: { value: this.trajTex },
            uTrajLen: { value: traj.length },
            uMembOpacity: { value: 0.45 },
            uLineOpacity: { value: 0.75 },
            uPointSize: { value: 1.0 },
            uStretch: { value: 2.8 },
            uOpacity: { value: 0.85 },
            uDensityNorm: { value: 0.5 },
            uLineGain: { value: 0.5 },
            uSparkle: { value: 0.7 },
            uBokehBias: { value: 1.0 },
            uFocusDist: { value: 5.75 },
            uAperture: { value: 0.55 },
            uViewportH: { value: 720 },
            uPixelRatio: { value: 1.0 },
            uFovScale: { value: 1000.0 }
        };

        // Main 3D scene: membrane -> additive filaments -> additive particles
        this.scene = new THREE.Scene();
        const membGeo = new THREE.PlaneGeometry(1, 1, this.software ? 80 : 120, this.software ? 48 : 72);
        this.membraneMaterial = new THREE.ShaderMaterial({
            uniforms: this.uniforms, vertexShader: MEMBRANE_VERT, fragmentShader: MEMBRANE_FRAG,
            transparent: true, side: THREE.DoubleSide, depthWrite: false, depthTest: false,
            blending: THREE.NormalBlending
        });
        this.membrane = new THREE.Mesh(membGeo, this.membraneMaterial);
        this.membrane.frustumCulled = false;
        this.membrane.renderOrder = 0;
        this.scene.add(this.membrane);

        this.#buildFilaments();
        this.#buildParticles();

        this.grid = new THREE.GridHelper(6, 12, 0x2b3a52, 0x162033);
        this.grid.position.y = -1.2;
        this.grid.material.transparent = true;
        this.grid.material.opacity = 0.35;
        this.grid.visible = false;
        this.axes = new THREE.AxesHelper(0.8);
        this.axes.visible = false;
        this.scene.add(this.grid, this.axes);

        // Background & post chain
        this.postCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
        this.bgUniforms = {
            uBgColor: { value: new THREE.Color("#04070d") },
            uHazeColor: { value: new THREE.Color("#16233d") },
            uHazeDensity: { value: 0.35 },
            uTime: this.uniforms.uTime,
            uAspect: { value: 16 / 9 }
        };
        this.bgLayer = MakeFullscreen(new THREE.ShaderMaterial({ uniforms: this.bgUniforms, vertexShader: QUAD_VERT, fragmentShader: BG_FRAG, depthTest: false, depthWrite: false }));
        this.preLayer = MakeFullscreen(new THREE.ShaderMaterial({
            uniforms: { tSrc: { value: null }, uThreshold: { value: 0.55 } },
            vertexShader: QUAD_VERT, fragmentShader: PREFILTER_FRAG, depthTest: false, depthWrite: false
        }));
        this.blurLayer = MakeFullscreen(new THREE.ShaderMaterial({
            uniforms: { tSrc: { value: null }, uStep: { value: new THREE.Vector2() } },
            vertexShader: QUAD_VERT, fragmentShader: BLUR_FRAG, depthTest: false, depthWrite: false
        }));
        this.compLayer = MakeFullscreen(new THREE.ShaderMaterial({
            uniforms: {
                tScene: { value: null }, tGlareA: { value: null }, tGlareB: { value: null },
                uGlareStrength: { value: 0.75 }, uExposure: { value: 1.15 },
                uVignette: { value: 0.35 }, uGrain: { value: 0.035 }, uChroma: { value: 0.15 },
                uTime: this.uniforms.uTime, uAspect: { value: 16 / 9 }
            },
            vertexShader: QUAD_VERT, fragmentShader: COMPOSITE_FRAG, depthTest: false, depthWrite: false
        }));

        this.targets = null;
        this.previewTarget = null;
        this.applyPreset(this.preset, { snapCamera: true });
        this.#bindOrbit();
        this.resize();
    }

    #buildFilaments() {
        const segs = this.segmentsPerLine;
        const vertsPerLine = segs * 2;
        const total = this.maxLines * vertsPerLine;
        const segAttr = new Float32Array(total * 4);
        const pos = new Float32Array(total * 3);
        for (let l = 0; l < this.maxLines; l++) {
            // Golden-ratio low-discrepancy strand IDs: ANY drawRange prefix covers all sub-parts uniformly
            const strand = ((l + 0.5) * 0.6180339887498949) % 1;
            const sh = ((Math.sin(l * 12.9898) * 43758.5453) % 1 + 1) % 1;
            for (let s = 0; s < segs; s++) {
                const v0 = (l * segs + s) * 2;
                const u0 = s / segs, u1 = (s + 1) / segs;
                segAttr.set([strand, u0, 0, sh], v0 * 4);
                segAttr.set([strand, u1, 0, sh], (v0 + 1) * 4);
            }
        }
        this.filamentGeometry = new THREE.BufferGeometry();
        this.filamentGeometry.setAttribute("position", new THREE.BufferAttribute(pos, 3));
        this.filamentGeometry.setAttribute("aSeg", new THREE.BufferAttribute(segAttr, 4));
        this.filamentMaterial = new THREE.ShaderMaterial({
            uniforms: this.uniforms, vertexShader: FILAMENT_VERT, fragmentShader: FILAMENT_FRAG,
            transparent: true, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false
        });
        this.filaments = new THREE.LineSegments(this.filamentGeometry, this.filamentMaterial);
        this.filaments.frustumCulled = false;
        this.filaments.renderOrder = 1;
        this.scene.add(this.filaments);
    }

    #buildParticles() {
        const n = this.maxParticles;
        const seeds = new Float32Array(n * 4);
        const idx = new Float32Array(n);
        const pos = new Float32Array(n * 3);
        let s = 0x7f4a7c15;
        const rand = () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 1000003) / 1000003; };
        for (let i = 0; i < n; i++) {
            seeds[i * 4] = rand(); seeds[i * 4 + 1] = rand(); seeds[i * 4 + 2] = rand(); seeds[i * 4 + 3] = rand();
            idx[i] = i;
        }
        this.particleGeometry = new THREE.BufferGeometry();
        this.particleGeometry.setAttribute("position", new THREE.BufferAttribute(pos, 3));
        this.particleGeometry.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 4));
        this.particleGeometry.setAttribute("aIndex", new THREE.BufferAttribute(idx, 1));
        this.particleMaterial = new THREE.ShaderMaterial({
            uniforms: this.uniforms, vertexShader: PARTICLE_VERT, fragmentShader: PARTICLE_FRAG,
            transparent: true, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false
        });
        this.points = new THREE.Points(this.particleGeometry, this.particleMaterial);
        this.points.frustumCulled = false;
        this.points.renderOrder = 2;
        this.scene.add(this.points);
    }

    #bindOrbit() {
        let drag = null;
        this.canvas.addEventListener("contextmenu", e => e.preventDefault());
        this.canvas.addEventListener("pointerdown", e => {
            drag = { x: e.clientX, y: e.clientY, az: this.camGoal.az, el: this.camGoal.el, tx: this.camGoal.target[0], ty: this.camGoal.target[1], pan: e.button === 2 || e.shiftKey };
            this.canvas.setPointerCapture(e.pointerId);
            this.camGoal.autoOrbit = 0;
        });
        this.canvas.addEventListener("pointermove", e => {
            if (!drag) return;
            const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
            if (drag.pan) {
                const k = this.camGoal.dist * 0.0016;
                this.camGoal.target[0] = drag.tx - dx * k;
                this.camGoal.target[1] = drag.ty + dy * k;
            } else {
                this.camGoal.az = drag.az - dx * 0.006;
                this.camGoal.el = Math.max(-1.35, Math.min(1.42, drag.el + dy * 0.005));
            }
            this.onCameraInteract?.();
        });
        const end = e => { if (drag) { drag = null; try { this.canvas.releasePointerCapture(e.pointerId); } catch { /* noop */ } } };
        this.canvas.addEventListener("pointerup", end);
        this.canvas.addEventListener("pointercancel", end);
        this.canvas.addEventListener("wheel", e => {
            e.preventDefault();
            if (e.altKey) {
                this.camGoal.focusDist = Math.max(0.5, Math.min(20, this.camGoal.focusDist + e.deltaY * 0.005));
            } else {
                this.camGoal.dist = Math.max(1.2, Math.min(18, this.camGoal.dist * Math.exp(e.deltaY * 0.0011)));
            }
            this.onCameraInteract?.();
        }, { passive: false });
    }

    applyPreset(next, { snapCamera = false, keepTime = true, preserveCamera = false } = {}) {
        this.preset = NormalizePreset(next);
        const pr = this.preset;
        const g = pr.globals;
        const u = this.uniforms;
        u.uForm.value = pr.formId;
        u.uSeed.value = +g.seed || 1.0;
        if (!keepTime) this.simTime = 18.0;
        u.uTime.value = this.simTime;

        const keys = FORM_SCHEMAS[pr.formId].controls.map(c => pr.formParams[c.key]);
        u.uFormA.value.set(keys[0] ?? 0, keys[1] ?? 0, keys[2] ?? 0, keys[3] ?? 0);
        u.uFormB.value.set(keys[4] ?? 0, keys[5] ?? 0, keys[6] ?? 0, keys[7] ?? 0);

        u.uCurlScale.value = +g.curlScale;
        u.uCurlStrength.value = +g.curlStrength;
        u.uCurlSpeed.value = +g.curlSpeed;
        u.uVortex.value = +g.vortex || 0;
        u.uFray.value = +g.fray;
        u.uCol0.value.set(pr.colors[0]); u.uCol1.value.set(pr.colors[1]);
        u.uCol2.value.set(pr.colors[2]); u.uCol3.value.set(pr.colors[3]);
        u.uHueShift.value = +g.hueShift || 0;
        u.uIrid.value = +g.iridescence;
        u.uRampMode.value = Math.max(0, Math.min(4, Math.round(+g.rampMode)));
        u.uMembOpacity.value = FORM_SCHEMAS[pr.formId].membrane ? +g.membraneOpacity : 0;
        u.uLineOpacity.value = +g.lineOpacity;
        u.uPointSize.value = +g.pointSize;
        u.uStretch.value = +g.stretch;
        u.uOpacity.value = +g.opacity;
        u.uSparkle.value = +g.sparkle;
        u.uBokehBias.value = +g.bokehBias;
        u.uFocusDist.value = +pr.camera.focusDist;
        u.uAperture.value = +pr.camera.aperture;

        this.membrane.visible = FORM_SCHEMAS[pr.formId].membrane && +g.membraneOpacity > 0.002;
        const pCount = Math.min(this.maxParticles, Math.max(0, Math.round(+g.count)));
        this.particleGeometry.setDrawRange(0, pCount);
        this.points.visible = pCount > 0;
        const lCount = Math.min(this.maxLines, Math.max(0, Math.round(+g.lineCount)));
        this.filamentGeometry.setDrawRange(0, lCount * this.segmentsPerLine * 2);
        this.filaments.visible = lCount > 0 && +g.lineOpacity > 0.002;
        this.stats.points = this.points.visible ? pCount : 0;
        this.stats.lineSegments = this.filaments.visible ? lCount * this.segmentsPerLine : 0;
        // Radiant-energy normalization keeps GPU (260k) & software (42k) exposure consistent & unclipped
        u.uDensityNorm.value = Math.max(0.12, Math.min(1.25, 58000 / Math.max(1, pCount))) * 0.42;
        u.uLineGain.value = Math.max(0.3, Math.min(1.0, 240 / Math.max(1, lCount))) * 0.55;

        this.bgUniforms.uBgColor.value.set(g.bgColor);
        this.bgUniforms.uHazeColor.value.set(g.hazeColor);
        this.bgUniforms.uHazeDensity.value = +g.hazeDensity;
        this.preLayer.material.uniforms.uThreshold.value = +g.glareThreshold;
        this.compLayer.material.uniforms.uGlareStrength.value = +g.glareStrength;
        this.compLayer.material.uniforms.uExposure.value = +g.exposure;
        this.compLayer.material.uniforms.uVignette.value = +g.vignette;
        this.compLayer.material.uniforms.uGrain.value = +g.grain;
        this.compLayer.material.uniforms.uChroma.value = +g.chroma || 0;

        const c = pr.camera;
        if (preserveCamera && this.camGoal) {
            this.camGoal.aperture = +c.aperture || this.camGoal.aperture;
            this.camGoal.focusDist = +c.focusDist || this.camGoal.focusDist;
            this.camGoal.autoOrbit = +g.autoOrbit || 0;
            return;
        }
        this.camGoal = {
            fov: +c.fov || 38, az: +c.az || 0, el: +c.el || 0, dist: +c.dist || 6,
            target: Array.isArray(c.target) ? c.target.map(Number) : [0, 0, 0],
            focusDist: +c.focusDist || +c.dist || 6, aperture: +c.aperture || 0.5,
            roll: +c.roll || 0, autoOrbit: +g.autoOrbit || 0
        };
        if (snapCamera) {
            this.camNow = JSON.parse(JSON.stringify(this.camGoal));
            this.#updateCameraTransform(0);
        }
    }

    /** Pull current smoothed/orbited camera back into preset JSON (call before export). */
    syncCameraToPreset() {
        const g = this.camGoal;
        this.preset.camera = {
            fov: +g.fov.toFixed(2), az: +g.az.toFixed(4), el: +g.el.toFixed(4), dist: +g.dist.toFixed(3),
            target: g.target.map(v => +(+v).toFixed(3)),
            focusDist: +g.focusDist.toFixed(3), aperture: +g.aperture.toFixed(3), roll: +g.roll.toFixed(4)
        };
        this.preset.globals.autoOrbit = +g.autoOrbit || 0;
        this.uniforms.uFocusDist.value = g.focusDist;
        this.uniforms.uAperture.value = g.aperture;
    }

    focusOnTarget() {
        const t = new THREE.Vector3(...this.camNow.target);
        this.camGoal.focusDist = +this.camera.position.distanceTo(t).toFixed(3);
        this.syncCameraToPreset();
        return this.camGoal.focusDist;
    }

    #updateCameraTransform(dt) {
        if (this.camGoal.autoOrbit) this.camGoal.az += dt * this.camGoal.autoOrbit * 0.25;
        const k = dt > 0 ? 1 - Math.exp(-dt * 9.0) : 1.0;
        const a = this.camNow, b = this.camGoal;
        a.fov += (b.fov - a.fov) * k;
        a.az += (b.az - a.az) * k;
        a.el += (b.el - a.el) * k;
        a.dist += (b.dist - a.dist) * k;
        a.roll += (b.roll - a.roll) * k;
        for (let i = 0; i < 3; i++) a.target[i] += (b.target[i] - a.target[i]) * k;

        const ce = Math.cos(a.el), se = Math.sin(a.el);
        this.camera.position.set(
            a.target[0] + Math.sin(a.az) * ce * a.dist,
            a.target[1] + se * a.dist,
            a.target[2] + Math.cos(a.az) * ce * a.dist
        );
        this.camera.up.set(Math.sin(a.roll), Math.cos(a.roll), 0);
        this.camera.lookAt(a.target[0], a.target[1], a.target[2]);
        if (Math.abs(this.camera.fov - a.fov) > 1e-3) {
            this.camera.fov = a.fov;
            this.camera.updateProjectionMatrix();
        }
        this.camera.updateMatrixWorld();
    }

    setQualityScale(scale) {
        this.userScale = Math.max(0.35, Math.min(2.0, +scale || 1.0));
        this.resize();
    }

    setGizmos(on) {
        this.showGizmos = !!on;
        this.grid.visible = this.axes.visible = this.showGizmos;
    }

    resize() {
        const w = Math.max(2, this.canvas.clientWidth || 1280);
        const h = Math.max(2, this.canvas.clientHeight || 720);
        const pr = Math.max(0.35, this.renderScale * this.userScale);
        this.renderer.setPixelRatio(pr);
        this.renderer.setSize(w, h, false);
        const bw = Math.max(2, Math.round(w * pr)), bh = Math.max(2, Math.round(h * pr));
        this.camera.aspect = w / h;
        this.camera.updateProjectionMatrix();

        this.uniforms.uViewportH.value = bh;
        this.uniforms.uPixelRatio.value = pr;
        this.uniforms.uFovScale.value = bh / (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov * 0.5)));
        this.bgUniforms.uAspect.value = w / h;
        this.compLayer.material.uniforms.uAspect.value = w / h;

        if (!this.targets) {
            const opts = { type: this.rtType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, stencilBuffer: false };
            this.targets = {
                scene: new THREE.WebGLRenderTarget(bw, bh, { ...opts, depthBuffer: true }),
                halfA: new THREE.WebGLRenderTarget(2, 2, opts),
                halfB: new THREE.WebGLRenderTarget(2, 2, opts),
                quarterA: new THREE.WebGLRenderTarget(2, 2, opts),
                quarterB: new THREE.WebGLRenderTarget(2, 2, opts)
            };
        }
        const t = this.targets;
        t.scene.setSize(bw, bh);
        const hw = Math.max(2, bw >> 1), hh = Math.max(2, bh >> 1);
        const qw = Math.max(2, bw >> 2), qh = Math.max(2, bh >> 2);
        t.halfA.setSize(hw, hh); t.halfB.setSize(hw, hh);
        t.quarterA.setSize(qw, qh); t.quarterB.setSize(qw, qh);
    }

    #renderPipeline(targetOut = null, skipGlare = false) {
        const r = this.renderer;
        const t = this.targets;
        const g = this.preset.globals;
        this.uniforms.uFovScale.value = (targetOut ? targetOut.height : t.scene.height) / (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov * 0.5)));
        r.info.reset();

        // 1. Background + 3D layers into HDR scene target (or preview target)
        const dst = targetOut || t.scene;
        r.setRenderTarget(dst);
        r.clear(true, true, false);
        r.render(this.bgLayer.scene, this.postCamera);
        r.render(this.scene, this.camera);
        this.stats.drawCalls = r.info.render.calls;

        const cu = this.compLayer.material.uniforms;
        cu.tScene.value = t.scene.texture;
        cu.tGlareA.value = t.halfA.texture;
        cu.tGlareB.value = t.quarterA.texture;
        if (targetOut) { r.setRenderTarget(null); return; }
        if (skipGlare || +g.glareStrength <= 0.001) {
            cu.uGlareStrength.value = 0;
            r.setRenderTarget(null);
            r.render(this.compLayer.scene, this.postCamera);
            return;
        }
        cu.uGlareStrength.value = +g.glareStrength;

        // 2. Soft-knee bright prefilter -> halfA
        this.preLayer.material.uniforms.tSrc.value = t.scene.texture;
        r.setRenderTarget(t.halfA);
        r.render(this.preLayer.scene, this.postCamera);

        // 3. Half-res separable blur
        const rad = Math.max(0.2, +g.glareRadius);
        const bu = this.blurLayer.material.uniforms;
        bu.tSrc.value = t.halfA.texture; bu.uStep.value.set(rad / t.halfA.width, 0);
        r.setRenderTarget(t.halfB); r.render(this.blurLayer.scene, this.postCamera);
        bu.tSrc.value = t.halfB.texture; bu.uStep.value.set(0, rad / t.halfA.height);
        r.setRenderTarget(t.halfA); r.render(this.blurLayer.scene, this.postCamera);

        // 4. Wide quarter-res blur
        bu.tSrc.value = t.halfA.texture; bu.uStep.value.set(rad * 1.6 / t.quarterA.width, 0);
        r.setRenderTarget(t.quarterB); r.render(this.blurLayer.scene, this.postCamera);
        bu.tSrc.value = t.quarterB.texture; bu.uStep.value.set(0, rad * 1.6 / t.quarterA.height);
        r.setRenderTarget(t.quarterA); r.render(this.blurLayer.scene, this.postCamera);

        // 5. Filmic composite to screen
        r.setRenderTarget(null);
        r.render(this.compLayer.scene, this.postCamera);
    }

    update(rawDt) {
        const dt = Math.min(0.1, Math.max(0, rawDt));
        if (this.playing) {
            this.simTime += dt * (+this.preset.globals.speed || 1);
            this.uniforms.uTime.value = this.simTime;
        }
        this.#updateCameraTransform(dt);
        this.uniforms.uFocusDist.value += (this.camGoal.focusDist - this.uniforms.uFocusDist.value) * Math.min(1, dt * 10 + (dt === 0 ? 1 : 0));
        this.uniforms.uAperture.value = this.camGoal.aperture;
        this.#renderPipeline(null);
    }

    seek(timeSec) {
        this.simTime = Math.max(0, +timeSec || 0);
        this.uniforms.uTime.value = this.simTime;
        this.#updateCameraTransform(0);
        this.#renderPipeline(null);
    }

    /** One-shot 3D thumbnail rendered through the same perspective camera & forms. */
    getPreviewDataUrl(presetLike, { width = 384, height = 216, timeSec = 19.2 } = {}) {
        const savedPreset = this.preset;
        const savedTime = this.simTime;
        const savedGoal = JSON.parse(JSON.stringify(this.camGoal));
        const savedNow = JSON.parse(JSON.stringify(this.camNow));
        const savedCam = { pos: this.camera.position.clone(), up: this.camera.up.clone(), quat: this.camera.quaternion.clone(), fov: this.camera.fov, aspect: this.camera.aspect };
        const savedGizmos = this.showGizmos;
        this.setGizmos(false);

        if (!this.previewTarget || this.previewTarget.width !== width || this.previewTarget.height !== height) {
            this.previewTarget?.dispose();
            this.previewTarget = new THREE.WebGLRenderTarget(width, height, {
                type: this.rtType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true, stencilBuffer: false
            });
        }
        const norm = NormalizePreset({ ...presetLike, globals: { ...presetLike.globals, count: Math.min(presetLike.globals?.count || 90000, this.software ? 22000 : 90000) } });
        this.applyPreset(norm, { snapCamera: true, keepTime: false });
        this.simTime = timeSec;
        this.uniforms.uTime.value = timeSec;
        this.uniforms.uPixelRatio.value = Math.max(0.65, width / 640);
        this.camera.aspect = width / height;
        this.camera.updateProjectionMatrix();

        const r = this.renderer;
        r.setRenderTarget(this.previewTarget);
        r.clear(true, true, false);
        r.render(this.bgLayer.scene, this.postCamera);
        r.render(this.scene, this.camera);
        const pixels = this.rtType === THREE.HalfFloatType ? new Uint16Array(width * height * 4) : new Uint8Array(width * height * 4);
        r.readRenderTargetPixels(this.previewTarget, 0, 0, width, height, pixels);
        r.setRenderTarget(null);

        const out = document.createElement("canvas");
        out.width = width; out.height = height;
        const ctx = out.getContext("2d");
        const img = ctx.createImageData(width, height);
        const row = width * 4;
        for (let y = 0; y < height; y++) {
            const src = (height - 1 - y) * row;
            for (let x = 0; x < row; x += 4) {
                for (let c = 0; c < 3; c++) {
                    const rawPx = pixels[src + x + c];
                    let unit;
                    if (this.rtType === THREE.HalfFloatType) {
                        const lin = Math.max(0, THREE.DataUtils.fromHalfFloat(rawPx)) * (+norm.globals.exposure || 1.15);
                        unit = Math.pow(lin / (1.0 + lin), 1.0 / 2.2);
                    } else {
                        unit = rawPx / 255;
                    }
                    img.data[(y * row) + x + c] = Math.round(Math.max(0, Math.min(1, unit)) * 255);
                }
                img.data[(y * row) + x + 3] = 255;
            }
        }
        ctx.putImageData(img, 0, 0);
        const url = out.toDataURL("image/jpeg", 0.88);

        this.applyPreset(savedPreset, { snapCamera: false, keepTime: true });
        this.simTime = savedTime;
        this.uniforms.uTime.value = savedTime;
        this.camGoal = savedGoal;
        this.camNow = savedNow;
        this.camera.position.copy(savedCam.pos);
        this.camera.up.copy(savedCam.up);
        this.camera.quaternion.copy(savedCam.quat);
        this.camera.fov = savedCam.fov;
        this.camera.aspect = savedCam.aspect;
        this.camera.updateProjectionMatrix();
        this.camera.updateMatrixWorld();
        this.setGizmos(savedGizmos);
        this.resize();
        return url;
    }

    capturePngDataUrl() {
        this.#updateCameraTransform(0);
        this.#renderPipeline(null);
        return this.canvas.toDataURL("image/png");
    }

    dispose() {
        for (const t of Object.values(this.targets || {})) t.dispose();
        this.previewTarget?.dispose();
        this.trajTex.dispose();
        this.particleGeometry.dispose(); this.particleMaterial.dispose();
        this.filamentGeometry.dispose(); this.filamentMaterial.dispose();
        this.membrane.geometry.dispose(); this.membraneMaterial.dispose();
        for (const l of [this.bgLayer, this.preLayer, this.blurLayer, this.compLayer]) { l.geometry.dispose(); l.material.dispose(); }
        this.renderer.dispose();
    }
}
