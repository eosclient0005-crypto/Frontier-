/*============================================================================================================================================
                                                CONTROLVEHICLEWEBGLRENDERER.JS
============================================================================================================================================*/
// 🧩 Three.js WebGL2 clearcoat renderer for the authentic Frontier ControlVehicle FCT1 mesh (RH Z-up, +X forward, +Y left)

import * as THREE from "three";
import { loadControlVehicleGeometry, AxleMounts } from "./VehicleGeometryLoader.js";

function bucketInterleaved(src, classifyFn) {
    const buckets = new Map();
    const stride = 10;
    for (let i = 0; i < src.length; i += stride * 3) {
        const r = src[i + 6], g = src[i + 7], b = src[i + 8], a = src[i + 9];
        const key = classifyFn(r, g, b, a);
        if (!buckets.has(key)) buckets.set(key, []);
        const dst = buckets.get(key);
        for (let v = 0; v < 3; v++) {
            const o = i + v * stride;
            dst.push(src[o], src[o + 1], src[o + 2], src[o + 3], src[o + 4], src[o + 5]);
        }
    }
    const out = new Map();
    for (const [key, arr] of buckets) {
        const geo = new THREE.BufferGeometry();
        const f = new Float32Array(arr);
        const count = f.length / 6;
        const pos = new Float32Array(count * 3);
        const nor = new Float32Array(count * 3);
        for (let k = 0; k < count; k++) {
            pos[k * 3] = f[k * 6]; pos[k * 3 + 1] = f[k * 6 + 1]; pos[k * 3 + 2] = f[k * 6 + 2];
            nor[k * 3] = f[k * 6 + 3]; nor[k * 3 + 1] = f[k * 6 + 4]; nor[k * 3 + 2] = f[k * 6 + 5];
        }
        geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
        geo.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
        geo.computeBoundingSphere();
        out.set(key, geo);
    }
    return out;
}

function classifyBody(r, g, b, a) {
    if (a < 0) return g > 0.8 ? "headlight" : (g > 0.5 ? "interiorLed" : "taillight");
    if (Math.abs(r - 0.12) < 0.012 && Math.abs(g - 0.30) < 0.012) return "paint";
    if (Math.abs(r - 0.07) < 0.012 && Math.abs(g - 0.08) < 0.012) return "aero";
    if (Math.abs(r - 0.22) < 0.012 && Math.abs(g - 0.25) < 0.012) return "trim";
    return "underbody";
}

function classifyWheel(r, g) {
    if (r < 0.1) return "tyre";
    if (g > 0.7) return "caliper";
    return "rim";
}

function buildRadialGlowTexture(inner = "rgba(255,255,255,0.85)") {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const ctx = c.getContext("2d");
    const grd = ctx.createRadialGradient(64, 64, 2, 64, 64, 64);
    grd.addColorStop(0, inner);
    grd.addColorStop(0.35, "rgba(255,255,255,0.28)");
    grd.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = grd;
    ctx.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
}

function terrainHeight(x, y, t = 0) {
    const r = Math.hypot(x, y);
    const rimMask = THREE.MathUtils.smoothstep(r, 3.8, 7.5);
    const h =
        Math.sin(x * 0.42 + 0.8) * Math.cos(y * 0.36 - 0.4) * 1.35 +
        Math.sin(x * 0.83 + y * 0.61) * 0.42 +
        Math.cos(x * 1.4 - y * 1.1) * 0.14;
    const trailRipple = Math.exp(-Math.pow(r - 3.1, 2) * 0.9) * (Math.sin(x * 1.2 + t * 0.15) * 0.22);
    return rimMask * (h + 0.55) + trailRipple - 0.06;
}

const XrayVertexShader = /* glsl */`
    varying vec3 vNormalW;
    varying vec3 vWorldPos;
    varying vec3 vLocalPos;
    void main() {
        vLocalPos = position;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vNormalW = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
    }
`;

const XrayFragmentShader = /* glsl */`
    uniform vec3 uColor;
    uniform vec3 uHotColor;
    uniform float uTime;
    uniform float uFrontZone;
    uniform float uRearZone;
    uniform float uWheelZone;
    varying vec3 vNormalW;
    varying vec3 vWorldPos;
    varying vec3 vLocalPos;
    void main() {
        vec3 V = normalize(cameraPosition - vWorldPos);
        float fres = pow(1.0 - abs(dot(normalize(vNormalW), V)), 2.1);
        float scan = smoothstep(0.055, 0.0, abs(fract(vLocalPos.z * 0.42 - uTime * 0.22) - 0.5) - 0.44);
        float gx = smoothstep(0.96, 1.0, abs(sin(vLocalPos.x * 14.0)));
        float gy = smoothstep(0.96, 1.0, abs(sin(vLocalPos.y * 14.0)));
        float gz = smoothstep(0.96, 1.0, abs(sin(vLocalPos.z * 14.0)));
        float grid = max(gx * gy, max(gy * gz, gx * gz)) * 0.32;

        float frontMask = smoothstep(1.9, 2.95, vLocalPos.x) * uFrontZone;
        float rearMask  = (1.0 - smoothstep(-2.95, -1.9, vLocalPos.x)) * uRearZone;
        float wheelMask = smoothstep(0.75, 1.15, abs(vLocalPos.y)) * (1.0 - smoothstep(0.65, 1.05, vLocalPos.z)) * uWheelZone;
        float hot = clamp(frontMask + rearMask + wheelMask, 0.0, 1.0);
        float bandPulse = 0.65 + 0.35 * sin(uTime * 4.0 - vLocalPos.x * 3.0);

        // Smoky translucent perception shell with bright emissive sensor bands (front / rear / wheels)
        vec3 shellCol = uColor * (0.16 + fres * 0.85 + grid * 0.55 + scan * 0.35);
        vec3 hotCol   = uHotColor * (1.15 + bandPulse * 0.65);
        vec3 col      = mix(shellCol, hotCol, clamp(hot * (0.55 + grid * 0.9 + fres * 0.4), 0.0, 1.0));
        float alpha   = clamp(0.045 + fres * 0.28 + grid * 0.15 + scan * 0.08 + hot * (0.58 + grid * 0.25), 0.0, 0.92);
        gl_FragColor  = vec4(col, alpha);
    }
`;

export class ControlVehicleWebGLRenderer {
    constructor(canvas) {
        this.canvas = canvas;
        this.renderer = new THREE.WebGLRenderer({
            canvas,
            antialias: true,
            alpha: true,
            powerPreference: "high-performance",
            preserveDrawingBuffer: true
        });
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        this.renderer.outputColorSpace = THREE.SRGBColorSpace;
        this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
        this.renderer.toneMappingExposure = 1.0;
        this.renderer.shadowMap.enabled = true;
        this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        this.renderer.setClearColor(0x000000, 0);

        this.scene = new THREE.Scene();
        this.scene.fog = new THREE.FogExp2(0x07090d, 0.024);

        this.camera = new THREE.PerspectiveCamera(33, 16 / 9, 0.08, 120);
        this.camera.up.set(0, 0, 1);

        this.clock = new THREE.Clock();
        this.glowTexture = buildRadialGlowTexture();
        this.ready = false;
        this.fpsSamples = [];
        this.lastFpsUpdate = 0;
        this.currentFps = 60;
        this.renderPaused = false;

        // Orbit + smooth tween channels
        this.orbit = { az: 0.72, el: 0.34, dist: 15.0, target: new THREE.Vector3(0, 0, 0.72), upBlend: 0 };
        this.orbitGoal = { az: 0.72, el: 0.34, dist: 15.0, target: new THREE.Vector3(0, 0, 0.72), upBlend: 0 };
        this.povMode = false;
        this.viewOffsetRatio = 0.155; // Home: shift car left of right widget rail
        this.viewOffsetGoal = 0.155;
        this.autoOrbit = true;
        this.lastUserOrbitTime = 0;
        this.activePreset = "hero";

        // Vehicle live channels
        this.channels = {
            bodyMode: "solid",
            sensorZone: "all",
            steerDeg: 18,
            rearSteerDeg: 6,
            pitchDeg: 0,
            rollDeg: 0,
            heave: 0,
            travel: [0, 0, 0, 0],
            driveMode: "auto",
            terrainActive: 0,
            terrainGoal: 0,
            ultrasonic: false,
            airflow: 0,
            airflowGoal: 0,
            airflowWarm: 0.5,
            headingRad: 0,
            accentColor: new THREE.Color("#ff7a1a"),
            ambientColor: new THREE.Color("#22d3ee"),
            ambientIntensity: 0.85,
            hotspots: { hood: false, tailgate: false, charge: false, diff: false },
            brake: false,
            wheelSpin: 0
        };
        this.smooth = {
            steer: THREE.MathUtils.degToRad(18),
            rearSteer: THREE.MathUtils.degToRad(6),
            pitch: 0,
            roll: 0,
            heave: 0,
            xrayBlend: 0
        };

        this.onFps = null;
        this.onOrbitChange = null;
        this.#constructEnvironment();
        this.#constructTurntable();
        this.#constructXrayAndHelpers();
        this.#bindOrbitInput();
        this.resize();
    }

    #constructEnvironment() {
        // Procedural studio softbox room baked to PMREM (zero external HDR fetch)
        const envScene = new THREE.Scene();
        envScene.background = new THREE.Color(0x0b0e13);
        const addPanel = (w, h, color, intensity, pos, lookAt) => {
            const m = new THREE.Mesh(
                new THREE.PlaneGeometry(w, h),
                new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity), side: THREE.DoubleSide })
            );
            m.position.set(...pos);
            m.lookAt(...lookAt);
            envScene.add(m);
        };
        addPanel(10, 3.5, 0xffffff, 5.0, [0, 0, 7], [0, 0, 0]);       // Overhead long softbox
        addPanel(5, 1.6, 0xe0f2fe, 3.4, [3, -5, 3.2], [0, 0, 0.8]);   // Cool right strip
        addPanel(5, 1.8, 0xfff7ed, 2.6, [-2, 5, 2.6], [0, 0, 0.8]);   // Warm left strip
        addPanel(2.5, 4, 0x22d3ee, 1.4, [-6, -2, 2], [0, 0, 1]);      // Cyan rear rim
        addPanel(2.5, 4, 0xff7a1a, 1.2, [6, 2, 2], [0, 0, 1]);        // Amber front rim
        const pmrem = new THREE.PMREMGenerator(this.renderer);
        this.envTexture = pmrem.fromScene(envScene, 0.04).texture;
        this.scene.environment = this.envTexture;
        pmrem.dispose();

        const hemi = new THREE.HemisphereLight(0x93c5fd, 0x0b0d12, 0.55);
        this.scene.add(hemi);

        this.keyLight = new THREE.DirectionalLight(0xffffff, 2.4);
        this.keyLight.position.set(4.5, 3.5, 8.5);
        this.keyLight.castShadow = true;
        this.keyLight.shadow.mapSize.set(2048, 2048);
        this.keyLight.shadow.camera.left = -6.5;
        this.keyLight.shadow.camera.right = 6.5;
        this.keyLight.shadow.camera.top = 6.5;
        this.keyLight.shadow.camera.bottom = -6.5;
        this.keyLight.shadow.camera.near = 1;
        this.keyLight.shadow.camera.far = 22;
        this.keyLight.shadow.bias = -0.00035;
        this.keyLight.shadow.normalBias = 0.02;
        this.scene.add(this.keyLight);

        this.rimLight = new THREE.DirectionalLight(0x7dd3fc, 1.15);
        this.rimLight.position.set(-5.5, -4.5, 4.2);
        this.scene.add(this.rimLight);

        this.accentLight = new THREE.DirectionalLight(0xff7a1a, 0.9);
        this.accentLight.position.set(-3.5, 5.5, 2.8);
        this.scene.add(this.accentLight);
    }

    #constructTurntable() {
        this.worldGroup = new THREE.Group();
        this.scene.add(this.worldGroup);

        const disc = new THREE.Mesh(
            new THREE.CircleGeometry(7.4, 96),
            new THREE.MeshStandardMaterial({ color: 0x0b0e13, metalness: 0.62, roughness: 0.36, envMapIntensity: 0.55 })
        );
        disc.position.z = -0.015;
        disc.receiveShadow = true;
        this.worldGroup.add(disc);

        // Soft contact shadow blob directly beneath chassis for grounded look
        const contact = new THREE.Mesh(
            new THREE.PlaneGeometry(7.2, 3.6),
            new THREE.MeshBasicMaterial({
                map: this.glowTexture, color: 0x000000, transparent: true, opacity: 0.85, depthWrite: false
            })
        );
        contact.position.z = 0.005;
        contact.scale.set(1.1, 1, 1);
        this.contactShadow = contact;
        this.worldGroup.add(contact);

        // Technical turntable rings & degree ticks (Integrated Center Stack style)
        this.ringGroup = new THREE.Group();
        this.worldGroup.add(this.ringGroup);
        const ringSpecs = [
            { r: 4.15, w: 0.012, op: 0.22, accent: true },
            { r: 5.2, w: 0.008, op: 0.13, accent: false },
            { r: 6.35, w: 0.014, op: 0.25, accent: true },
            { r: 7.15, w: 0.008, op: 0.14, accent: false }
        ];
        this.ringMaterials = [];
        for (const spec of ringSpecs) {
            const mat = new THREE.MeshBasicMaterial({
                color: spec.accent ? 0xff7a1a : 0x94a3b8,
                transparent: true, opacity: spec.op, depthWrite: false, side: THREE.DoubleSide
            });
            this.ringMaterials.push({ mat, baseOp: spec.op, accent: spec.accent });
            const ring = new THREE.Mesh(new THREE.RingGeometry(spec.r, spec.r + spec.w, 160), mat);
            ring.position.z = 0.002;
            this.ringGroup.add(ring);
        }
        const tickPositions = [];
        for (let i = 0; i < 120; i++) {
            const a = (i / 120) * Math.PI * 2;
            const major = i % 10 === 0;
            const r0 = 6.35;
            const r1 = r0 + (major ? 0.26 : 0.1);
            tickPositions.push(Math.cos(a) * r0, Math.sin(a) * r0, 0.003, Math.cos(a) * r1, Math.sin(a) * r1, 0.003);
        }
        const tickGeo = new THREE.BufferGeometry();
        tickGeo.setAttribute("position", new THREE.Float32BufferAttribute(tickPositions, 3));
        this.tickMaterial = new THREE.LineBasicMaterial({ color: 0xff7a1a, transparent: true, opacity: 0.34 });
        this.ringGroup.add(new THREE.LineSegments(tickGeo, this.tickMaterial));

        const grid = new THREE.GridHelper(36, 72, 0x1c2635, 0x121822);
        grid.rotation.x = Math.PI / 2;
        grid.position.z = -0.025;
        grid.material.transparent = true;
        grid.material.opacity = 0.42;
        this.worldGroup.add(grid);

        // Topographic contour terrain ring (Off-road HMI style)
        const terrainGeo = new THREE.PlaneGeometry(30, 30, 96, 96);
        const tPos = terrainGeo.attributes.position;
        for (let i = 0; i < tPos.count; i++) {
            const x = tPos.getX(i), y = tPos.getY(i);
            tPos.setZ(i, terrainHeight(x, y));
        }
        terrainGeo.computeVertexNormals();
        this.terrainSolidMat = new THREE.MeshStandardMaterial({
            color: 0x11151c, roughness: 0.96, metalness: 0.05, transparent: true, opacity: 0.0
        });
        this.terrainSolid = new THREE.Mesh(terrainGeo, this.terrainSolidMat);
        this.terrainSolid.position.z = -0.04;
        this.terrainSolid.receiveShadow = true;
        this.worldGroup.add(this.terrainSolid);

        const wireGeo = new THREE.WireframeGeometry(terrainGeo);
        this.terrainWireMat = new THREE.LineBasicMaterial({ color: 0xd99b52, transparent: true, opacity: 0.12, depthWrite: false });
        this.terrainWire = new THREE.LineSegments(wireGeo, this.terrainWireMat);
        this.terrainWire.position.z = -0.035;
        this.worldGroup.add(this.terrainWire);

        // Forward dashcam highway (visible only in POV recorder mode)
        this.povRoadGroup = new THREE.Group();
        this.povRoadGroup.visible = false;
        const asphalt = new THREE.Mesh(
            new THREE.PlaneGeometry(90, 9.2),
            new THREE.MeshStandardMaterial({ color: 0x141920, roughness: 0.88, metalness: 0.08 })
        );
        asphalt.position.set(48, 0, -0.008);
        asphalt.receiveShadow = true;
        this.povRoadGroup.add(asphalt);
        const lineMat = new THREE.MeshBasicMaterial({ color: 0xe2e8f0 });
        const edgeMat = new THREE.MeshBasicMaterial({ color: 0xfbbf24 });
        for (const y of [-4.4, 4.4]) {
            const edge = new THREE.Mesh(new THREE.PlaneGeometry(90, 0.12), edgeMat);
            edge.position.set(48, y, 0.002);
            this.povRoadGroup.add(edge);
        }
        for (let x = 6; x < 92; x += 6) {
            for (const y of [-1.5, 1.5]) {
                const dash = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 0.1), lineMat);
                dash.position.set(x, y, 0.002);
                this.povRoadGroup.add(dash);
            }
        }
        const postMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.6 });
        const reflectorMat = new THREE.MeshBasicMaterial({ color: 0xff7a1a });
        for (let x = 8; x < 90; x += 10) {
            for (const side of [-1, 1]) {
                const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 1.1), postMat);
                post.position.set(x, side * 5.1, 0.55);
                const refl = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.14, 0.1), reflectorMat);
                refl.position.set(x - 0.06, side * 5.1, 0.95);
                this.povRoadGroup.add(post, refl);
            }
        }
        this.worldGroup.add(this.povRoadGroup);
    }

    #constructXrayAndHelpers() {
        this.xrayMaterial = new THREE.ShaderMaterial({
            vertexShader: XrayVertexShader,
            fragmentShader: XrayFragmentShader,
            uniforms: {
                uColor: { value: new THREE.Color("#22d3ee") },
                uHotColor: { value: new THREE.Color("#a5f3fc") },
                uTime: { value: 0 },
                uFrontZone: { value: 1 },
                uRearZone: { value: 1 },
                uWheelZone: { value: 0.6 }
            },
            transparent: true,
            depthWrite: false,
            blending: THREE.NormalBlending,
            side: THREE.DoubleSide
        });

        // Underbody neon ribbon + floor glow
        this.underglowGroup = new THREE.Group();
        const pts = [
            new THREE.Vector3(2.75, -1.02, 0.06), new THREE.Vector3(2.9, 0, 0.06), new THREE.Vector3(2.75, 1.02, 0.06),
            new THREE.Vector3(0, 1.14, 0.06), new THREE.Vector3(-2.75, 1.02, 0.06), new THREE.Vector3(-2.9, 0, 0.06),
            new THREE.Vector3(-2.75, -1.02, 0.06), new THREE.Vector3(0, -1.14, 0.06)
        ];
        const curve = new THREE.CatmullRomCurve3(pts, true, "catmullrom", 0.35);
        this.underglowMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.85 });
        const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 96, 0.018, 6, true), this.underglowMat);
        this.underglowGroup.add(tube);

        this.floorGlowMat = new THREE.MeshBasicMaterial({
            map: this.glowTexture, color: 0x22d3ee, transparent: true, opacity: 0.16,
            blending: THREE.AdditiveBlending, depthWrite: false
        });
        const floorGlow = new THREE.Mesh(new THREE.PlaneGeometry(7.6, 4.0), this.floorGlowMat);
        floorGlow.position.z = 0.008;
        this.underglowGroup.add(floorGlow);

        this.underglowLightA = new THREE.PointLight(0x22d3ee, 2.2, 4.5, 2);
        this.underglowLightA.position.set(1.6, 0, 0.18);
        this.underglowLightB = new THREE.PointLight(0x22d3ee, 2.2, 4.5, 2);
        this.underglowLightB.position.set(-1.6, 0, 0.18);
        this.underglowGroup.add(this.underglowLightA, this.underglowLightB);

        // Ultrasonic parking arcs (front + rear concentric distance bands)
        this.ultrasonicGroup = new THREE.Group();
        const arcColors = [0xff2d55, 0xff7a1a, 0xfbbf24, 0x94a3b8, 0x64748b];
        this.ultrasonicMats = [];
        for (const side of [1, -1]) {
            for (let k = 0; k < 5; k++) {
                const r = 0.45 + k * 0.42;
                const mat = new THREE.MeshBasicMaterial({
                    color: arcColors[k], transparent: true, opacity: 0.5 - k * 0.07,
                    side: THREE.DoubleSide, depthWrite: false
                });
                this.ultrasonicMats.push({ mat, k, baseOp: 0.52 - k * 0.07 });
                const geo = new THREE.RingGeometry(r, r + 0.035, 40, 1, -0.95, 1.9);
                const arc = new THREE.Mesh(geo, mat);
                arc.position.set(side * 2.95, 0, 0.04);
                if (side < 0) arc.rotation.z = Math.PI;
                this.ultrasonicGroup.add(arc);
            }
        }
        this.ultrasonicGroup.visible = false;

        // Part hotspot rings on hood, tailgate/bed & charge flap (Center Stack Widget style)
        this.hotspotMarkers = {};
        const markerDefs = {
            hood: { pos: [2.1, 0, 1.2], size: 0.5 },
            tailgate: { pos: [-2.45, 0, 1.24], size: 0.52 },
            charge: { pos: [-1.7, 1.08, 1.05], size: 0.24 },
            diff: { pos: [0.1, 0, 1.86], size: 0.24 }
        };
        for (const [key, def] of Object.entries(markerDefs)) {
            const g = new THREE.Group();
            g.position.set(...def.pos);
            const mat = new THREE.MeshBasicMaterial({
                color: 0xff7a1a, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
            });
            const ring = new THREE.Mesh(new THREE.RingGeometry(def.size * 0.85, def.size, 48), mat);
            if (key === "charge") ring.rotation.y = Math.PI / 2;
            const glow = new THREE.Sprite(new THREE.SpriteMaterial({
                map: this.glowTexture, color: 0xff7a1a, transparent: true, opacity: 0.26, blending: THREE.AdditiveBlending, depthWrite: false
            }));
            glow.scale.setScalar(def.size * 3.4);
            g.add(ring, glow);
            g.visible = false;
            this.hotspotMarkers[key] = { group: g, mat, glowMat: glow.material, size: def.size };
        }

        // Damper travel indicator bars above each wheel (orange off-road bars)
        this.damperBars = [];
        for (let i = 0; i < 4; i++) {
            const m = AxleMounts[i];
            const mat = new THREE.MeshBasicMaterial({ color: 0xff7a1a, transparent: true, opacity: 0.9 });
            const bar = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.045, 1), mat);
            bar.renderOrder = 6;
            mat.depthTest = false;
            bar.position.set(m.mount[0], m.mount[1] * 1.30, 0.72);
            bar.visible = false;
            this.damperBars.push(bar);
        }

        // Cabin airflow streamline particles
        const airflowCount = 160;
        this.airflowSeeds = new Float32Array(airflowCount * 4);
        const airflowPositions = new Float32Array(airflowCount * 3);
        for (let i = 0; i < airflowCount; i++) {
            this.airflowSeeds[i * 4] = Math.random();               // phase
            this.airflowSeeds[i * 4 + 1] = (Math.random() - 0.5);   // lateral spread
            this.airflowSeeds[i * 4 + 2] = Math.random() < 0.5 ? 1 : -1; // driver / passenger
            this.airflowSeeds[i * 4 + 3] = 0.6 + Math.random() * 0.8;  // speed
        }
        const afGeo = new THREE.BufferGeometry();
        afGeo.setAttribute("position", new THREE.BufferAttribute(airflowPositions, 3));
        this.airflowMat = new THREE.PointsMaterial({
            map: this.glowTexture, color: 0x7dd3fc, size: 0.16, transparent: true, opacity: 0,
            blending: THREE.AdditiveBlending, depthWrite: false
        });
        this.airflowPoints = new THREE.Points(afGeo, this.airflowMat);

        // Translucent cabin-cutaway shell (Climate 3D airflow preview)
        this.cutawayMaterial = new THREE.MeshPhysicalMaterial({
            color: 0x94e2f5, metalness: 0.12, roughness: 0.18,
            transparent: true, opacity: 0.17, depthWrite: false,
            side: THREE.DoubleSide, clearcoat: 0.7, clearcoatRoughness: 0.15
        });
    }

    async load() {
        const data = await loadControlVehicleGeometry();
        this.triangleTotal = data.triangleTotal;

        this.vehicleRoot = new THREE.Group();
        this.scene.add(this.vehicleRoot);

        this.chassisGroup = new THREE.Group();
        this.vehicleRoot.add(this.chassisGroup);

        // Clearcoat paint & companion body materials
        this.paintMaterial = new THREE.MeshPhysicalMaterial({
            color: new THREE.Color("#1f4d43"),
            metalness: 0.68, roughness: 0.24,
            clearcoat: 1.0, clearcoatRoughness: 0.07,
            envMapIntensity: 1.25
        });
        const bodyMaterials = {
            paint: this.paintMaterial,
            aero: new THREE.MeshStandardMaterial({ color: 0x0e1014, roughness: 0.58, metalness: 0.28 }),
            trim: new THREE.MeshStandardMaterial({ color: 0x3a414c, roughness: 0.3, metalness: 0.78 }),
            underbody: new THREE.MeshStandardMaterial({ color: 0x1c2129, roughness: 0.44, metalness: 0.62 }),
            headlight: new THREE.MeshStandardMaterial({ color: 0xbcd2e0, emissive: 0xcfeaff, emissiveIntensity: 0.45, roughness: 0.22, metalness: 0.35 }),
            taillight: new THREE.MeshStandardMaterial({ color: 0x6b1018, emissive: 0xff1f35, emissiveIntensity: 0.85, roughness: 0.28, metalness: 0.2 }),
            interiorLed: new THREE.MeshBasicMaterial({ color: 0x22d3ee })
        };
        this.bodyMaterials = bodyMaterials;
        this.bodyMeshes = [];

        const opaqueBuckets = bucketInterleaved(data.bodyOpaque, classifyBody);
        for (const [key, geo] of opaqueBuckets) {
            const mesh = new THREE.Mesh(geo, bodyMaterials[key] || bodyMaterials.underbody);
            mesh.userData.solidMaterial = mesh.material;
            mesh.userData.isBodyPanel = key === "paint" || key === "aero" || key === "trim" || key === "underbody";
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            this.chassisGroup.add(mesh);
            this.bodyMeshes.push(mesh);
        }

        this.canopyMaterial = new THREE.MeshPhysicalMaterial({
            color: 0x0b1620, metalness: 0.15, roughness: 0.06,
            transparent: true, opacity: 0.76,
            clearcoat: 1.0, clearcoatRoughness: 0.04,
            envMapIntensity: 1.4, depthWrite: false
        });
        const canopyBuckets = bucketInterleaved(data.bodyCanopy, classifyBody);
        this.canopyMeshes = [];
        for (const [, geo] of canopyBuckets) {
            const mesh = new THREE.Mesh(geo, this.canopyMaterial);
            mesh.userData.solidMaterial = this.canopyMaterial;
            mesh.renderOrder = 2;
            this.chassisGroup.add(mesh);
            this.canopyMeshes.push(mesh);
        }

        // Real cockpit interior & steering wheel visible through canopy and in X-Ray
        this.interiorGroup = new THREE.Group();
        this.chassisGroup.add(this.interiorGroup);
        const alcantaraMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0.18 });
        this.interiorGroup.add(this.#vertexColoredMesh(data.cockpitMesh, alcantaraMat));
        this.steeringWheelPivot = new THREE.Group();
        this.steeringWheelPivot.position.set(0.56, 0.34, 1.12);
        const swMesh = this.#vertexColoredMesh(data.steeringWheel, alcantaraMat);
        swMesh.position.set(-0.56, -0.34, -1.12);
        this.steeringWheelPivot.add(swMesh);
        this.interiorGroup.add(this.steeringWheelPivot);

        // Headlight & taillight lens glow sprites + real spot beams
        for (const y of [-0.86, 0.86]) {
            const s = new THREE.Sprite(new THREE.SpriteMaterial({
                map: this.glowTexture, color: 0xdff4ff, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false
            }));
            s.position.set(3.12, y, 0.97);
            s.scale.setScalar(0.45);
            this.chassisGroup.add(s);
            this.bodyMeshes.push(s);

            const spot = new THREE.SpotLight(0xdff4ff, 6.0, 16, 0.42, 0.65, 1.4);
            spot.position.set(3.08, y, 0.98);
            spot.target.position.set(12, y * 1.4, 0);
            this.chassisGroup.add(spot, spot.target);

            const tail = new THREE.Sprite(new THREE.SpriteMaterial({
                map: this.glowTexture, color: 0xff1f35, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false
            }));
            tail.position.set(-3.13, y, 1.08);
            tail.scale.setScalar(0.75);
            this.chassisGroup.add(tail);
            if (!this.tailSprites) this.tailSprites = [];
            this.tailSprites.push(tail);
        }

        // Four independently steered & articulated wheel assemblies
        const tyreMat = new THREE.MeshStandardMaterial({ color: 0x121418, roughness: 0.88, metalness: 0.04 });
        const rimMat = new THREE.MeshStandardMaterial({ color: 0x9ca6b4, roughness: 0.2, metalness: 0.94, envMapIntensity: 1.2 });
        this.caliperMaterial = new THREE.MeshStandardMaterial({
            color: 0xff7a1a, emissive: 0xff7a1a, emissiveIntensity: 0.22, roughness: 0.34, metalness: 0.4
        });
        const wheelMats = { tyre: tyreMat, rim: rimMat, caliper: this.caliperMaterial };
        const leftBuckets = bucketInterleaved(data.wheelLeft, classifyWheel);
        const rightBuckets = bucketInterleaved(data.wheelRight, classifyWheel);

        this.wheelAssemblies = [];
        AxleMounts.forEach((m, idx) => {
            const travelGroup = new THREE.Group();
            travelGroup.position.set(...m.mount);
            const steerGroup = new THREE.Group();
            const spinGroup = new THREE.Group();
            const buckets = m.mirror ? rightBuckets : leftBuckets;
            for (const [key, geo] of buckets) {
                const mesh = new THREE.Mesh(geo, wheelMats[key]);
                mesh.castShadow = true;
                mesh.receiveShadow = true;
                mesh.userData.solidMaterial = mesh.material;
                mesh.userData.wheelKey = key;
                spinGroup.add(mesh);
            }
            steerGroup.add(spinGroup);
            travelGroup.add(steerGroup);
            this.vehicleRoot.add(travelGroup);
            const tyreShadow = new THREE.Mesh(
                new THREE.PlaneGeometry(1.35, 0.95),
                new THREE.MeshBasicMaterial({ map: this.glowTexture, color: 0x000000, transparent: true, opacity: 0.82, depthWrite: false })
            );
            tyreShadow.position.set(m.mount[0], m.mount[1], 0.007);
            this.vehicleRoot.add(tyreShadow);
            this.wheelAssemblies.push({ def: m, travelGroup, steerGroup, spinGroup, baseZ: m.mount[2], tyreShadow });
        });

        // Attach dynamic helpers
        this.vehicleRoot.add(this.underglowGroup, this.ultrasonicGroup);
        for (const h of Object.values(this.hotspotMarkers)) this.chassisGroup.add(h.group);
        for (const b of this.damperBars) this.vehicleRoot.add(b);
        this.chassisGroup.add(this.airflowPoints);

        this.ready = true;
        this.setAccentColor("#ff7a1a");
        this.applyBodyMode(this.channels.bodyMode);
        return { triangles: this.triangleTotal };
    }

    #vertexColoredMesh(src, material) {
        const stride = 10;
        const count = src.length / stride;
        const pos = new Float32Array(count * 3);
        const nor = new Float32Array(count * 3);
        const col = new Float32Array(count * 3);
        for (let i = 0; i < count; i++) {
            const o = i * stride;
            pos[i * 3] = src[o]; pos[i * 3 + 1] = src[o + 1]; pos[i * 3 + 2] = src[o + 2];
            nor[i * 3] = src[o + 3]; nor[i * 3 + 1] = src[o + 4]; nor[i * 3 + 2] = src[o + 5];
            if (src[o + 9] < 0) {
                col[i * 3] = 0.3; col[i * 3 + 1] = 0.95; col[i * 3 + 2] = 0.85;
            } else {
                col[i * 3] = src[o + 6] * 1.9; col[i * 3 + 1] = src[o + 7] * 1.9; col[i * 3 + 2] = src[o + 8] * 1.9;
            }
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
        geo.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
        geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
        const mesh = new THREE.Mesh(geo, material);
        mesh.castShadow = true;
        return mesh;
    }

    #bindOrbitInput() {
        let drag = null;
        this.canvas.addEventListener("pointerdown", (e) => {
            if (this.povMode) return;
            drag = { x: e.clientX, y: e.clientY, az: this.orbitGoal.az, el: this.orbitGoal.el };
            this.canvas.setPointerCapture(e.pointerId);
            this.lastUserOrbitTime = performance.now();
            this.activePreset = "custom";
        });
        this.canvas.addEventListener("pointermove", (e) => {
            if (!drag) return;
            const dx = e.clientX - drag.x;
            const dy = e.clientY - drag.y;
            this.orbitGoal.az = drag.az - dx * 0.0075;
            this.orbitGoal.el = THREE.MathUtils.clamp(drag.el + dy * 0.0055, 0.06, 1.35);
            this.orbitGoal.upBlend = 0;
            this.lastUserOrbitTime = performance.now();
            if (this.onOrbitChange) this.onOrbitChange(this.orbitGoal);
        });
        const endDrag = () => { drag = null; };
        this.canvas.addEventListener("pointerup", endDrag);
        this.canvas.addEventListener("pointercancel", endDrag);
        this.canvas.addEventListener("wheel", (e) => {
            if (this.povMode) return;
            e.preventDefault();
            this.orbitGoal.dist = THREE.MathUtils.clamp(this.orbitGoal.dist * (1 + Math.sign(e.deltaY) * 0.09), 7.5, 24);
            this.lastUserOrbitTime = performance.now();
        }, { passive: false });
    }

    setViewPreset(name) {
        this.activePreset = name;
        this.povMode = name === "dashcam";
        if (this.povRoadGroup) this.povRoadGroup.visible = this.povMode;
        this.lastUserOrbitTime = performance.now();
        const presets = {
            hero: { az: 0.72, el: 0.34, dist: 15.0, upBlend: 0, target: [0, 0, 0.72] },
            front34: { az: 0.72, el: 0.33, dist: 14.2, upBlend: 0, target: [0, 0, 0.75] },
            rear34: { az: Math.PI - 0.68, el: 0.35, dist: 14.6, upBlend: 0, target: [0, 0, 0.75] },
            top: { az: 0.0001, el: 1.52, dist: 14.8, upBlend: 1, target: [0, 0, 0.3] },
            front: { az: 0.0, el: 0.18, dist: 13.0, upBlend: 0, target: [0.4, 0, 0.8] },
            rear: { az: Math.PI, el: 0.2, dist: 13.0, upBlend: 0, target: [-0.4, 0, 0.8] },
            side: { az: Math.PI / 2, el: 0.16, dist: 15.0, upBlend: 0, target: [0, 0, 0.8] },
            cockpit: { az: 1.15, el: 0.3, dist: 8.4, upBlend: 0, target: [0.45, 0.1, 1.08] }
        };
        const p = presets[name] || presets.hero;
        if (p) {
            // Shortest azimuth path
            let az = p.az;
            while (az - this.orbit.az > Math.PI) az -= Math.PI * 2;
            while (az - this.orbit.az < -Math.PI) az += Math.PI * 2;
            this.orbitGoal.az = az;
            this.orbitGoal.el = p.el;
            this.orbitGoal.dist = p.dist * (this.compactFraming && name !== "top" && name !== "cockpit" ? 1.10 : 1.0);
            this.orbitGoal.upBlend = p.upBlend;
            this.orbitGoal.target.set(...p.target);
        }
    }

    setViewOffsetRatio(ratio) {
        const wasCompact = this.compactFraming;
        this.compactFraming = ratio >= 0.19;
        this.viewOffsetGoal = ratio;
        if (wasCompact !== this.compactFraming && this.activePreset !== "custom") this.setViewPreset(this.activePreset);
    }

    setProximityCm(cm) {
        this.proximityCm = cm;
    }

    applyBodyMode(mode) {
        this.channels.bodyMode = mode;
        if (!this.ready) return;
        const xray = mode === "xray";
        const cutaway = mode === "cutaway";
        for (const mesh of this.bodyMeshes) {
            if (mesh.isSprite) continue;
            if (mesh.userData.isBodyPanel) {
                mesh.material = xray ? this.xrayMaterial : cutaway ? this.cutawayMaterial : mesh.userData.solidMaterial;
                mesh.castShadow = !xray && !cutaway;
                mesh.renderOrder = xray ? 4 : cutaway ? 3 : 0;
            }
        }
        for (const mesh of this.canopyMeshes) {
            mesh.material = xray ? this.xrayMaterial : cutaway ? this.cutawayMaterial : this.canopyMaterial;
            mesh.renderOrder = xray ? 4 : cutaway ? 3 : 2;
        }
        for (const w of this.wheelAssemblies) {
            for (const mesh of w.spinGroup.children) {
                mesh.material = xray ? this.xrayMaterial : mesh.userData.solidMaterial;
                mesh.castShadow = !xray;
            }
        }
        this.keyLight.intensity = xray ? 0.65 : cutaway ? 1.8 : 2.4;
        this.contactShadow.material.opacity = xray ? 0.3 : cutaway ? 0.6 : 0.85;
        this.updateSensorZoneUniforms();
    }

    setSensorZone(zone) {
        this.channels.sensorZone = zone;
        this.updateSensorZoneUniforms();
    }

    updateSensorZoneUniforms() {
        const z = this.channels.sensorZone;
        const u = this.xrayMaterial.uniforms;
        u.uFrontZone.value = z === "all" || z === "front" ? 1.0 : 0.0;
        u.uRearZone.value = z === "all" || z === "rear" ? 1.0 : 0.0;
        u.uWheelZone.value = z === "all" || z === "wheels" ? 1.0 : 0.0;
    }

    setSteering(frontDeg, rearDeg = this.channels.rearSteerDeg) {
        this.channels.steerDeg = frontDeg;
        this.channels.rearSteerDeg = rearDeg;
    }

    setArticulation({ pitchDeg = 0, rollDeg = 0, heave = 0, travel = [0, 0, 0, 0] }) {
        this.channels.pitchDeg = pitchDeg;
        this.channels.rollDeg = rollDeg;
        this.channels.heave = heave;
        this.channels.travel = travel;
    }

    setDriveMode(mode) {
        this.channels.driveMode = mode;
        const terrainOn = mode === "offroad";
        this.channels.terrainGoal = terrainOn ? 1 : 0;
        if (mode === "sport") {
            this.setArticulation({ pitchDeg: 0, rollDeg: 0, heave: -0.07, travel: [0, 0, 0, 0] });
        } else if (mode === "tow") {
            this.setArticulation({ pitchDeg: -1.2, rollDeg: 0, heave: 0.02, travel: [0.02, 0.02, -0.03, -0.03] });
        } else if (!terrainOn) {
            this.setArticulation({ pitchDeg: 0, rollDeg: 0, heave: 0, travel: [0, 0, 0, 0] });
        }
    }

    setTerrainActive(active) {
        this.channels.terrainGoal = active ? 1 : 0;
    }

    setUltrasonic(active) {
        this.channels.ultrasonic = active;
        this.ultrasonicGroup.visible = active;
    }

    setAirflow(active, warm01 = 0.5) {
        this.channels.airflowGoal = active ? 1 : 0;
        this.channels.airflowWarm = warm01;
    }

    setPaintColor(hex) {
        if (this.paintMaterial) this.paintMaterial.color.set(hex);
    }

    setAccentColor(hex) {
        const c = new THREE.Color(hex);
        this.channels.accentColor.copy(c);
        this.accentLight.color.copy(c);
        if (this.caliperMaterial) {
            this.caliperMaterial.color.copy(c);
            this.caliperMaterial.emissive.copy(c);
        }
        for (const r of this.ringMaterials) if (r.accent) r.mat.color.copy(c);
        if (this.tickMaterial) this.tickMaterial.color.copy(c);
        for (const b of this.damperBars) b.material.color.copy(c);
        for (const h of Object.values(this.hotspotMarkers)) {
            h.mat.color.copy(c);
            h.glowMat.color.copy(c);
        }
    }

    setAmbientColor(hex, intensity = this.channels.ambientIntensity) {
        const c = new THREE.Color(hex);
        this.channels.ambientColor.copy(c);
        this.channels.ambientIntensity = intensity;
        this.underglowMat.color.copy(c);
        this.floorGlowMat.color.copy(c);
        this.underglowLightA.color.copy(c);
        this.underglowLightB.color.copy(c);
        if (this.bodyMaterials?.interiorLed) this.bodyMaterials.interiorLed.color.copy(c);
    }

    setHotspots(partial) {
        Object.assign(this.channels.hotspots, partial);
        for (const [k, h] of Object.entries(this.hotspotMarkers)) {
            h.group.visible = !!this.channels.hotspots[k];
        }
    }

    captureFrame() {
        this.renderer.render(this.scene, this.camera);
        return this.canvas.toDataURL("image/jpeg", 0.82);
    }

    projectPoint(localVec3) {
        if (!this.ready) return null;
        const v = localVec3.clone();
        this.chassisGroup.localToWorld(v);
        v.project(this.camera);
        const rect = this.canvas.getBoundingClientRect();
        return {
            x: (v.x * 0.5 + 0.5) * rect.width,
            y: (-v.y * 0.5 + 0.5) * rect.height,
            visible: v.z < 1
        };
    }

    resize() {
        const w = Math.max(2, this.canvas.clientWidth);
        const h = Math.max(2, this.canvas.clientHeight);
        this.renderer.setSize(w, h, false);
        this.camera.aspect = w / h;
        this.camera.updateProjectionMatrix();
    }

    update() {
        if (!this.ready) return;
        const rawDt = this.clock.getDelta();
        const dt = Math.min(rawDt, 0.25); // camera & UI easing stay real-time even on software WebGL
        const t = this.clock.elapsedTime;
        const k = 1 - Math.exp(-dt * 6.5);
        const ks = 1 - Math.exp(-dt * 9.0);

        // FPS meter
        this.fpsSamples.push(dt);
        if (this.fpsSamples.length > 30) this.fpsSamples.shift();
        if (t - this.lastFpsUpdate > 0.5) {
            const avg = this.fpsSamples.reduce((a, b) => a + b, 0) / Math.max(1, this.fpsSamples.length);
            this.currentFps = Math.round(1 / Math.max(1e-4, avg));
            this.lastFpsUpdate = t;
            if (this.onFps) this.onFps(this.currentFps);
        }

        // Gentle idle turntable drift when untouched for >8s on hero
        if (this.autoOrbit && this.activePreset === "hero" && performance.now() - this.lastUserOrbitTime > 8000) {
            this.orbitGoal.az += dt * 0.045;
        }

        this.orbit.az += (this.orbitGoal.az - this.orbit.az) * k;
        this.orbit.el += (this.orbitGoal.el - this.orbit.el) * k;
        this.orbit.dist += (this.orbitGoal.dist - this.orbit.dist) * k;
        this.orbit.upBlend += (this.orbitGoal.upBlend - this.orbit.upBlend) * k;
        this.orbit.target.lerp(this.orbitGoal.target, k);
        this.viewOffsetRatio += (this.viewOffsetGoal - this.viewOffsetRatio) * k;

        // Camera placement (Z-up spherical; lerps up-vector toward +X in top view)
        if (this.povMode) {
            this.camera.up.set(0, 0, 1);
            this.camera.position.set(3.08, 0, 1.24);
            this.camera.lookAt(18, 0, -0.35);
        } else {
            const ce = Math.cos(this.orbit.el), se = Math.sin(this.orbit.el);
            const px = this.orbit.target.x + this.orbit.dist * ce * Math.cos(this.orbit.az);
            const py = this.orbit.target.y + this.orbit.dist * ce * Math.sin(this.orbit.az);
            const pz = this.orbit.target.z + this.orbit.dist * se;
            this.camera.position.set(px, py, pz);
            this.camera.up.set(this.orbit.upBlend, 0, 1 - this.orbit.upBlend).normalize();
            this.camera.lookAt(this.orbit.target);
        }

        const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
        if (Math.abs(this.viewOffsetRatio) > 0.001 && !this.povMode) {
            const shift = Math.round(w * this.viewOffsetRatio);
            this.camera.setViewOffset(w, h, shift, 0, w, h);
        } else {
            this.camera.clearViewOffset();
        }

        // Smooth vehicle dynamics
        const ch = this.channels;
        this.smooth.steer += (THREE.MathUtils.degToRad(ch.steerDeg) - this.smooth.steer) * ks;
        this.smooth.rearSteer += (THREE.MathUtils.degToRad(ch.rearSteerDeg) - this.smooth.rearSteer) * ks;
        this.smooth.pitch += (THREE.MathUtils.degToRad(ch.pitchDeg) - this.smooth.pitch) * k;
        this.smooth.roll += (THREE.MathUtils.degToRad(ch.rollDeg) - this.smooth.roll) * k;
        this.smooth.heave += (ch.heave - this.smooth.heave) * k;

        // RH Z-up: pitch around +Y, roll around +X
        this.chassisGroup.rotation.set(this.smooth.roll, -this.smooth.pitch, 0, "ZYX");
        this.chassisGroup.position.z = this.smooth.heave;
        this.vehicleRoot.rotation.z = ch.headingRad;
        this.steeringWheelPivot.rotation.y = -this.smooth.steer * 3.2;

        const showDampers = ch.terrainActive > 0.15;
        this.wheelAssemblies.forEach((w, i) => {
            const tr = ch.travel[i] || 0;
            w.travelGroup.position.z += (w.baseZ + tr - w.travelGroup.position.z) * ks;
            w.steerGroup.rotation.z = w.def.front ? this.smooth.steer : -this.smooth.rearSteer;
            w.spinGroup.rotation.y = ch.wheelSpin;
            const bar = this.damperBars[i];
            bar.visible = showDampers;
            if (showDampers) {
                const len = THREE.MathUtils.clamp(0.34 + (tr - this.smooth.heave) * 2.4, 0.12, 0.68);
                bar.scale.z = len;
                bar.position.z = 0.78 + len * 0.5;
                bar.material.opacity = ch.terrainActive * 0.95;
            }
        });

        // Terrain blend
        ch.terrainActive += (ch.terrainGoal - ch.terrainActive) * k;
        this.terrainSolidMat.opacity = ch.terrainActive * 0.82;
        this.terrainWireMat.opacity = 0.03 + ch.terrainActive * 0.34;
        this.terrainSolid.visible = ch.terrainActive > 0.01;
        this.terrainWire.position.z = -0.035 + Math.sin(t * 0.4) * 0.01 * ch.terrainActive;

        // Turntable ring slow counter-rotation
        this.ringGroup.rotation.z = t * 0.025;

        // X-Ray shader time
        this.xrayMaterial.uniforms.uTime.value = t;

        // Ultrasonic pulse
        if (this.ultrasonicGroup.visible) {
            const cm = this.proximityCm ?? 85;
            const activeBand = cm < 30 ? 0 : cm < 55 ? 1 : cm < 85 ? 2 : cm < 130 ? 3 : 4;
            for (const u of this.ultrasonicMats) {
                const nearBoost = u.k <= activeBand ? 1.35 : 0.35;
                u.mat.opacity = Math.min(0.95, u.baseOp * nearBoost * (0.65 + 0.35 * Math.sin(t * 4.5 - u.k * 0.9)));
            }
        }

        // Hotspot pulse
        for (const h of Object.values(this.hotspotMarkers)) {
            if (!h.group.visible) continue;
            const s = 1 + Math.sin(t * 4.2) * 0.08;
            h.group.children[0].scale.setScalar(s);
            h.glowMat.opacity = 0.20 + Math.sin(t * 4.2) * 0.08;
        }

        // Underglow intensity
        const gi = ch.ambientIntensity;
        this.underglowMat.opacity = 0.85 * gi;
        this.floorGlowMat.opacity = 0.07 * gi;
        this.underglowLightA.intensity = this.underglowLightB.intensity = 1.1 * gi;

        // Brake lights
        if (this.tailSprites) {
            for (const s of this.tailSprites) s.material.opacity = ch.brake ? 0.95 : 0.5;
        }

        // Cabin airflow streamlines
        ch.airflow += (ch.airflowGoal - ch.airflow) * k;
        this.airflowPoints.visible = ch.airflow > 0.01;
        if (this.airflowPoints.visible) {
            const posAttr = this.airflowPoints.geometry.attributes.position;
            const arr = posAttr.array;
            const n = this.airflowSeeds.length / 4;
            for (let i = 0; i < n; i++) {
                const ph = (this.airflowSeeds[i * 4] + t * 0.28 * this.airflowSeeds[i * 4 + 3]) % 1;
                const lat = this.airflowSeeds[i * 4 + 1];
                const side = this.airflowSeeds[i * 4 + 2];
                arr[i * 3] = 1.05 - ph * 2.1;
                arr[i * 3 + 1] = side * 0.34 + lat * (0.25 + ph * 0.5);
                arr[i * 3 + 2] = 1.12 + Math.sin(ph * Math.PI) * 0.22 + lat * 0.18;
            }
            posAttr.needsUpdate = true;
            this.airflowMat.opacity = ch.airflow * 0.8;
            const cool = new THREE.Color("#38bdf8"), warm = new THREE.Color("#fb923c");
            this.airflowMat.color.copy(cool).lerp(warm, ch.airflowWarm);
        }

        this.renderer.render(this.scene, this.camera);
    }
}
