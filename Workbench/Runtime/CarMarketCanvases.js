/*============================================================================================================================================
                                                CARMARKETCANVASES.JS
============================================================================================================================================*/
// 🧩 HiDPI 2D HMI instrument canvases layered alongside the WebGL2 ControlVehicle surface

export function prepareCanvas(canvas) {
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(2, Math.round(rect.width || canvas.width));
    const h = Math.max(2, Math.round(rect.height || canvas.height));
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
    }
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, w, h };
}

export function parseHexRgb(hex) {
    const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
    if (!m) return [255, 122, 26];
    return [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)];
}

export function drawWaveform(canvas, { time = 0, playing = true, accent = "#ff7a1a", bars = 48, progress = 0.38 } = {}) {
    const p = prepareCanvas(canvas);
    if (!p) return;
    const { ctx, w, h } = p;
    ctx.clearRect(0, 0, w, h);
    const [r, g, b] = parseHexRgb(accent);
    const gap = w / bars;
    const bw = Math.max(1.5, gap * 0.46);
    for (let i = 0; i < bars; i++) {
        const u = i / (bars - 1);
        const env = Math.sin(u * Math.PI) * 0.65 + 0.25;
        const beat = playing
            ? (Math.sin(time * 6.2 + i * 0.7) * 0.32 + Math.sin(time * 11.3 + i * 1.9) * 0.22 + 0.56)
            : 0.32 + Math.sin(i * 0.9) * 0.12;
        const bh = Math.max(2, h * env * Math.min(1, beat));
        const x = i * gap + (gap - bw) / 2;
        const y = (h - bh) / 2;
        const played = u <= progress;
        ctx.fillStyle = played ? `rgba(${r},${g},${b},0.95)` : `rgba(${r},${g},${b},0.28)`;
        ctx.beginPath();
        ctx.roundRect(x, y, bw, bh, bw / 2);
        ctx.fill();
    }
}

const StreetBlocks = [
    { x: 0.06, y: 0.08, w: 0.17, h: 0.2 }, { x: 0.28, y: 0.06, w: 0.18, h: 0.16 },
    { x: 0.52, y: 0.08, w: 0.16, h: 0.18 }, { x: 0.74, y: 0.06, w: 0.2, h: 0.22 },
    { x: 0.05, y: 0.36, w: 0.19, h: 0.2 }, { x: 0.3, y: 0.31, w: 0.15, h: 0.22 },
    { x: 0.53, y: 0.35, w: 0.18, h: 0.17 }, { x: 0.77, y: 0.36, w: 0.17, h: 0.2 },
    { x: 0.07, y: 0.65, w: 0.16, h: 0.22 }, { x: 0.29, y: 0.62, w: 0.19, h: 0.24 },
    { x: 0.54, y: 0.61, w: 0.16, h: 0.24 }, { x: 0.76, y: 0.64, w: 0.18, h: 0.22 }
];

const RoutePoints = [
    [0.18, 0.88], [0.18, 0.58], [0.49, 0.58], [0.49, 0.28], [0.72, 0.28], [0.72, 0.13]
];

export function drawNavigationMap(canvas, { time = 0, accent = "#ff7a1a", night = true, detailed = false, streetName = "Beethovenstr." } = {}) {
    const p = prepareCanvas(canvas);
    if (!p) return;
    const { ctx, w, h } = p;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = night ? "#0a0e14" : "#e8edf2";
    ctx.fillRect(0, 0, w, h);

    // Park & water
    ctx.fillStyle = night ? "rgba(34,197,94,0.08)" : "#cde7cf";
    ctx.beginPath();
    ctx.ellipse(w * 0.86, h * 0.82, w * 0.14, h * 0.13, 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = night ? "rgba(56,189,248,0.18)" : "#b8ddf5";
    ctx.lineWidth = Math.max(5, w * 0.022);
    ctx.beginPath();
    ctx.moveTo(-10, h * 0.28);
    ctx.bezierCurveTo(w * 0.3, h * 0.22, w * 0.55, h * 0.98, w + 10, h * 0.52);
    ctx.stroke();

    // City blocks
    for (const b of StreetBlocks) {
        ctx.fillStyle = night ? "#121822" : "#d7dee7";
        ctx.strokeStyle = night ? "#1e2735" : "#c4cdd8";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(b.x * w, b.y * h, b.w * w, b.h * h, 3);
        ctx.fill();
        ctx.stroke();
    }

    // Major & minor roads
    ctx.strokeStyle = night ? "#1f2937" : "#ffffff";
    ctx.lineWidth = Math.max(2, w * 0.008);
    for (const y of [0.3, 0.58, 0.88]) {
        ctx.beginPath(); ctx.moveTo(0, h * y); ctx.lineTo(w, h * y); ctx.stroke();
    }
    for (const x of [0.18, 0.49, 0.72]) {
        ctx.beginPath(); ctx.moveTo(w * x, 0); ctx.lineTo(w * x, h); ctx.stroke();
    }

    if (detailed) {
        ctx.fillStyle = night ? "rgba(148,163,184,0.55)" : "#64748b";
        ctx.font = `${Math.max(9, w * 0.016)}px "DM Sans UI", sans-serif`;
        ctx.fillText(streetName, w * 0.5 + 5, h * 0.45);
        ctx.fillText("Kruishofstraat", w * 0.22, h * 0.565);
        ctx.fillText("Edelsheimlaan", w * 0.185, h * 0.18);
        ctx.fillText("N 51.18103 · S 4.39744", w * 0.03, h * 0.96);
    }

    // Active route glow + core
    const pts = RoutePoints.map(([x, y]) => [x * w, y * h]);
    const tracePath = () => {
        ctx.beginPath();
        ctx.moveTo(pts[0][0], pts[0][1]);
        for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    };
    ctx.lineJoin = "round"; ctx.lineCap = "round";
    ctx.strokeStyle = accent + "33";
    ctx.lineWidth = Math.max(8, w * 0.024);
    tracePath(); ctx.stroke();
    ctx.strokeStyle = accent;
    ctx.lineWidth = Math.max(3, w * 0.009);
    tracePath(); ctx.stroke();

    // Destination pin
    const [dx, dy] = pts[pts.length - 1];
    ctx.fillStyle = accent;
    ctx.beginPath(); ctx.arc(dx, dy, Math.max(4, w * 0.012), 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "#fff"; ctx.lineWidth = 1.5; ctx.stroke();

    // Animated vehicle chevron along route
    const segLengths = [];
    let total = 0;
    for (let i = 1; i < pts.length; i++) {
        const L = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
        segLengths.push(L); total += L;
    }
    let d = (time * 0.035 % 1) * total;
    let seg = 0;
    while (seg < segLengths.length - 1 && d > segLengths[seg]) { d -= segLengths[seg]; seg++; }
    const u = d / segLengths[seg];
    const ax = pts[seg][0], ay = pts[seg][1];
    const bx = pts[seg + 1][0], by = pts[seg + 1][1];
    const cx = ax + (bx - ax) * u, cy = ay + (by - ay) * u;
    const ang = Math.atan2(by - ay, bx - ax);

    ctx.save();
    ctx.translate(cx, cy);
    ctx.fillStyle = accent + "2e";
    ctx.beginPath(); ctx.arc(0, 0, Math.max(10, w * 0.028), 0, Math.PI * 2); ctx.fill();
    ctx.rotate(ang);
    const s = Math.max(6, w * 0.017);
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.moveTo(s * 1.2, 0); ctx.lineTo(-s * 0.8, -s * 0.75); ctx.lineTo(-s * 0.35, 0); ctx.lineTo(-s * 0.8, s * 0.75);
    ctx.closePath(); ctx.fill();
    ctx.restore();
}

export function drawInclinometer(canvas, { pitchDeg = 0, rollDeg = 0, accent = "#ff7a1a", time = 0 } = {}) {
    const p = prepareCanvas(canvas);
    if (!p) return;
    const { ctx, w, h } = p;
    ctx.clearRect(0, 0, w, h);
    const cx = w / 2, cy = h / 2;
    const R = Math.min(w, h) * 0.44;

    ctx.strokeStyle = "rgba(255,255,255,0.12)";
    ctx.lineWidth = 1.5;
    for (const f of [0.35, 0.68, 1.0]) {
        ctx.beginPath(); ctx.arc(cx, cy, R * f, 0, Math.PI * 2); ctx.stroke();
    }
    // Horizon line tilts with roll & shifts with pitch
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-rollDeg * Math.PI / 180);
    const py = pitchDeg * (R / 30);
    ctx.strokeStyle = "rgba(148,163,184,0.45)";
    ctx.setLineDash([4, 4]);
    ctx.beginPath(); ctx.moveTo(-R, 0); ctx.lineTo(R, 0); ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(-R * 0.82, py); ctx.lineTo(R * 0.82, py); ctx.stroke();
    ctx.restore();

    // Center crosshair
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(cx - 9, cy); ctx.lineTo(cx + 9, cy);
    ctx.moveTo(cx, cy - 9); ctx.lineTo(cx, cy + 9);
    ctx.stroke();
}

export function drawFrictionCircle(canvas, { gx = 0, gy = 0, accent = "#ff7a1a", trail = [] } = {}) {
    const p = prepareCanvas(canvas);
    if (!p) return;
    const { ctx, w, h } = p;
    ctx.clearRect(0, 0, w, h);
    const cx = w / 2, cy = h / 2, R = Math.min(w, h) * 0.43;
    ctx.strokeStyle = "rgba(255,255,255,0.14)";
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy, R * 0.5, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx - R, cy); ctx.lineTo(cx + R, cy); ctx.moveTo(cx, cy - R); ctx.lineTo(cx, cy + R); ctx.stroke();

    for (let i = 0; i < trail.length; i++) {
        const pt = trail[i];
        const a = (i / trail.length) * 0.5;
        ctx.fillStyle = `rgba(255,255,255,${a})`;
        ctx.beginPath(); ctx.arc(cx + pt[0] * R, cy - pt[1] * R, 2.2, 0, Math.PI * 2); ctx.fill();
    }
    const px = cx + gx * R, py = cy - gy * R;
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(px, py); ctx.stroke();
    ctx.fillStyle = accent;
    ctx.beginPath(); ctx.arc(px, py, 6, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "#fff"; ctx.lineWidth = 1.5; ctx.stroke();
}

export function drawEnergyChart(canvas, { accent = "#ff7a1a", mode = "consumption" } = {}) {
    const p = prepareCanvas(canvas);
    if (!p) return;
    const { ctx, w, h } = p;
    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = "rgba(255,255,255,0.07)";
    ctx.lineWidth = 1;
    for (let i = 1; i < 4; i++) {
        const y = (h * i) / 4;
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
    }
    const n = 28;
    const bw = w / n;
    for (let i = 0; i < n; i++) {
        let v;
        if (mode === "elevation") {
            v = 0.25 + Math.sin(i * 0.24) * 0.18 + Math.sin(i * 0.6) * 0.1 + (i > 14 && i < 21 ? 0.25 : 0);
        } else {
            v = 0.32 + Math.sin(i * 0.45) * 0.2 + Math.cos(i * 1.1) * 0.12 + (i % 7 === 0 ? 0.22 : 0);
        }
        const bh = Math.max(3, v * h);
        const regen = mode === "consumption" && (i === 9 || i === 17 || i === 24);
        ctx.fillStyle = regen ? "#3dd68c" : (i > n - 5 ? accent + "66" : accent);
        ctx.beginPath();
        ctx.roundRect(i * bw + 1.5, h - bh, bw - 3, bh, 2);
        ctx.fill();
    }
}

export function drawRadar(canvas, { time = 0, accent = "#ff7a1a" } = {}) {
    const p = prepareCanvas(canvas);
    if (!p) return;
    const { ctx, w, h } = p;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "#071019";
    ctx.fillRect(0, 0, w, h);
    const cx = w * 0.5, cy = h * 0.58, R = Math.min(w, h) * 0.46;

    ctx.strokeStyle = "rgba(148,163,184,0.16)";
    ctx.lineWidth = 1;
    for (const f of [0.33, 0.66, 1.0]) { ctx.beginPath(); ctx.arc(cx, cy, R * f, 0, Math.PI * 2); ctx.stroke(); }
    ctx.beginPath(); ctx.moveTo(cx - R, cy); ctx.lineTo(cx + R, cy); ctx.moveTo(cx, cy - R); ctx.lineTo(cx, cy + R); ctx.stroke();

    const cells = [
        { x: -0.42, y: -0.35, r: 0.28, c: ["rgba(34,197,94,0.55)", "rgba(250,204,21,0.6)"] },
        { x: 0.28, y: -0.48, r: 0.32, c: ["rgba(250,204,21,0.5)", "rgba(239,68,68,0.62)"] },
        { x: 0.55, y: 0.15, r: 0.2, c: ["rgba(34,197,94,0.45)", "rgba(56,189,248,0.4)"] }
    ];
    for (const cell of cells) {
        const g = ctx.createRadialGradient(cx + cell.x * R, cy + cell.y * R, 1, cx + cell.x * R, cy + cell.y * R, cell.r * R);
        g.addColorStop(0, cell.c[1]);
        g.addColorStop(0.55, cell.c[0]);
        g.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(cx + cell.x * R, cy + cell.y * R, cell.r * R, 0, Math.PI * 2); ctx.fill();
    }

    // Route line
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(cx - R * 0.5, cy + R * 0.7); ctx.lineTo(cx, cy); ctx.lineTo(cx + R * 0.25, cy - R * 0.75); ctx.stroke();

    // Rotating sweep
    const ang = time * 1.1;
    const sweep = ctx.createConicGradient ? ctx.createConicGradient(ang - 0.7, cx, cy) : null;
    if (sweep) {
        sweep.addColorStop(0, "rgba(56,189,248,0)");
        sweep.addColorStop(0.12, "rgba(56,189,248,0.25)");
        sweep.addColorStop(0.121, "rgba(56,189,248,0)");
        sweep.addColorStop(1, "rgba(56,189,248,0)");
        ctx.fillStyle = sweep;
        ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fill();
    }
    ctx.strokeStyle = "#38bdf8";
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(ang) * R, cy + Math.sin(ang) * R); ctx.stroke();

    ctx.fillStyle = accent;
    ctx.beginPath(); ctx.arc(cx, cy, 5, 0, Math.PI * 2); ctx.fill();
}

export function drawSpectrum(canvas, { time = 0, playing = true, bands = null, accent = "#3dd68c" } = {}) {
    const p = prepareCanvas(canvas);
    if (!p) return;
    const { ctx, w, h } = p;
    ctx.clearRect(0, 0, w, h);
    const n = 28;
    const gap = w / n;
    const [r, g, b] = parseHexRgb(accent);
    for (let i = 0; i < n; i++) {
        const base = bands ? (bands[Math.floor(i / 2)] || 0) : 0;
        const wave = playing ? (Math.sin(time * (4 + i * 0.12) + i * 0.8) * 0.35 + 0.55) : 0.18;
        const v = Math.min(1, Math.max(0.05, wave * (0.95 - i * 0.018) + base * 0.004));
        const bh = v * h;
        const grd = ctx.createLinearGradient(0, h - bh, 0, h);
        grd.addColorStop(0, `rgba(${r},${g},${b},1)`);
        grd.addColorStop(1, `rgba(${r},${g},${b},0.25)`);
        ctx.fillStyle = grd;
        ctx.fillRect(i * gap + 1.5, h - bh, gap - 3, bh);
    }
}

export function drawGsensor(canvas, { time = 0, accent = "#ff7a1a" } = {}) {
    const p = prepareCanvas(canvas);
    if (!p) return;
    const { ctx, w, h } = p;
    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = "rgba(255,255,255,0.08)";
    for (let i = 1; i < 4; i++) {
        ctx.beginPath(); ctx.moveTo(0, (h * i) / 4); ctx.lineTo(w, (h * i) / 4); ctx.stroke();
    }
    const colors = [accent, "#38bdf8", "#3dd68c"];
    for (let ch = 0; ch < 3; ch++) {
        ctx.strokeStyle = colors[ch];
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        for (let x = 0; x <= w; x += 3) {
            const u = x / w;
            const spike = Math.exp(-Math.pow((u - 0.72) * 28, 2)) * (ch === 0 ? 0.38 : -0.22);
            const y = h * 0.5 + Math.sin(u * 14 + time * 2.2 + ch * 2) * h * 0.07 - spike * h;
            if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.stroke();
    }
}

export function drawAnalogClock(canvas, { date = new Date(), accent = "#ff7a1a" } = {}) {
    const p = prepareCanvas(canvas);
    if (!p) return;
    const { ctx, w, h } = p;
    ctx.clearRect(0, 0, w, h);
    const cx = w / 2, cy = h / 2, R = Math.min(w, h) * 0.45;

    const face = ctx.createRadialGradient(cx - R * 0.2, cy - R * 0.25, R * 0.1, cx, cy, R);
    face.addColorStop(0, "#ffffff");
    face.addColorStop(1, "#dbe2ea");
    ctx.fillStyle = face;
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "#64748b"; ctx.lineWidth = 2; ctx.stroke();

    for (let i = 0; i < 60; i++) {
        const a = (i / 60) * Math.PI * 2;
        const major = i % 5 === 0;
        ctx.strokeStyle = major ? "#1e293b" : "#94a3b8";
        ctx.lineWidth = major ? 2.2 : 1;
        const r0 = R * (major ? 0.83 : 0.89);
        ctx.beginPath();
        ctx.moveTo(cx + Math.sin(a) * r0, cy - Math.cos(a) * r0);
        ctx.lineTo(cx + Math.sin(a) * R * 0.94, cy - Math.cos(a) * R * 0.94);
        ctx.stroke();
    }
    const sec = date.getSeconds() + date.getMilliseconds() / 1000;
    const min = date.getMinutes() + sec / 60;
    const hr = (date.getHours() % 12) + min / 60;
    const hand = (angle, len, width, color) => {
        ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = "round";
        ctx.beginPath(); ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.sin(angle) * R * len, cy - Math.cos(angle) * R * len);
        ctx.stroke();
    };
    hand((hr / 12) * Math.PI * 2, 0.5, 5, "#0f172a");
    hand((min / 60) * Math.PI * 2, 0.74, 3.4, "#0f172a");
    hand((sec / 60) * Math.PI * 2, 0.84, 1.6, accent);
    ctx.fillStyle = accent;
    ctx.beginPath(); ctx.arc(cx, cy, 5, 0, Math.PI * 2); ctx.fill();
}

// ── Playable Parked Mini-Game: Pulse Breaker ─────────────────────────────────
export class PulseBreakerGame {
    constructor(canvas, { accent = "#a855f7" } = {}) {
        this.canvas = canvas;
        this.accent = accent;
        this.reset();
        this.keys = { left: false, right: false };
        this.pointerX = null;
        this.running = true;
        this.onScore = null;

        this.keyDown = (e) => {
            if (e.key === "ArrowLeft" || e.key === "a") this.keys.left = true;
            if (e.key === "ArrowRight" || e.key === "d") this.keys.right = true;
            if (e.key === " ") { e.preventDefault(); this.launch(); }
        };
        this.keyUp = (e) => {
            if (e.key === "ArrowLeft" || e.key === "a") this.keys.left = false;
            if (e.key === "ArrowRight" || e.key === "d") this.keys.right = false;
        };
        this.move = (e) => {
            const r = canvas.getBoundingClientRect();
            this.pointerX = e.clientX - r.left;
        };
        this.click = () => this.launch();
        window.addEventListener("keydown", this.keyDown);
        window.addEventListener("keyup", this.keyUp);
        canvas.addEventListener("pointermove", this.move);
        canvas.addEventListener("pointerdown", this.click);
    }

    reset() {
        this.w = 640; this.h = 360;
        this.paddle = { x: 270, w: 100, h: 10 };
        this.ball = { x: 320, y: 290, vx: 0, vy: 0, r: 6, stuck: true };
        this.score = 0;
        this.lives = 3;
        this.bricks = [];
        const cols = 10, rows = 5;
        const hues = ["#ff2d55", "#ff7a1a", "#fbbf24", "#22d3ee", "#a855f7"];
        for (let r = 0; r < rows; r++) {
            for (let c = 0; c < cols; c++) {
                this.bricks.push({ x: 42 + c * 56, y: 34 + r * 22, w: 50, h: 15, color: hues[r], alive: true });
            }
        }
    }

    launch() {
        if (this.ball.stuck && this.lives > 0) {
            this.ball.stuck = false;
            this.ball.vx = 185 * (Math.random() < 0.5 ? -1 : 1);
            this.ball.vy = -230;
        } else if (this.bricks.every(b => !b.alive) || this.lives <= 0) {
            this.reset();
        }
    }

    update(dt) {
        if (!this.running) return;
        dt = Math.min(dt, 0.033);
        if (this.pointerX != null) {
            const scaleX = this.w / Math.max(1, this.canvas.getBoundingClientRect().width);
            const targetX = this.pointerX * scaleX - this.paddle.w / 2;
            this.paddle.x += (targetX - this.paddle.x) * Math.min(1, dt * 18);
        }
        if (this.keys.left) this.paddle.x -= 380 * dt;
        if (this.keys.right) this.paddle.x += 380 * dt;
        this.paddle.x = Math.max(8, Math.min(this.w - this.paddle.w - 8, this.paddle.x));

        const b = this.ball;
        if (b.stuck) {
            b.x = this.paddle.x + this.paddle.w / 2;
            b.y = this.h - 34 - b.r;
        } else if (this.lives > 0) {
            b.x += b.vx * dt;
            b.y += b.vy * dt;
            if (b.x < b.r + 8) { b.x = b.r + 8; b.vx = Math.abs(b.vx); }
            if (b.x > this.w - b.r - 8) { b.x = this.w - b.r - 8; b.vx = -Math.abs(b.vx); }
            if (b.y < b.r + 8) { b.y = b.r + 8; b.vy = Math.abs(b.vy); }

            const py = this.h - 34;
            if (b.vy > 0 && b.y + b.r >= py && b.y - b.r <= py + this.paddle.h &&
                b.x >= this.paddle.x - b.r && b.x <= this.paddle.x + this.paddle.w + b.r) {
                b.y = py - b.r;
                const hit = (b.x - (this.paddle.x + this.paddle.w / 2)) / (this.paddle.w / 2);
                const speed = Math.min(430, Math.hypot(b.vx, b.vy) * 1.025);
                const ang = hit * 1.05;
                b.vx = Math.sin(ang) * speed;
                b.vy = -Math.cos(ang) * speed;
            }

            for (const br of this.bricks) {
                if (!br.alive) continue;
                if (b.x + b.r > br.x && b.x - b.r < br.x + br.w && b.y + b.r > br.y && b.y - b.r < br.y + br.h) {
                    br.alive = false;
                    this.score += 10;
                    if (this.onScore) this.onScore(this.score);
                    const overlapX = Math.min(b.x + b.r - br.x, br.x + br.w - (b.x - b.r));
                    const overlapY = Math.min(b.y + b.r - br.y, br.y + br.h - (b.y - b.r));
                    if (overlapX < overlapY) b.vx = -b.vx; else b.vy = -b.vy;
                    break;
                }
            }

            if (b.y > this.h + 12) {
                this.lives -= 1;
                b.stuck = true;
                b.vx = b.vy = 0;
            }
        }

        this.render();
    }

    render() {
        const ctx = this.canvas.getContext("2d");
        const rect = this.canvas.getBoundingClientRect();
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const cw = Math.max(2, Math.round(rect.width * dpr)), ch = Math.max(2, Math.round(rect.height * dpr));
        if (this.canvas.width !== cw || this.canvas.height !== ch) { this.canvas.width = cw; this.canvas.height = ch; }
        ctx.setTransform((cw / this.w), 0, 0, (ch / this.h), 0, 0);
        ctx.fillStyle = "#07060f";
        ctx.fillRect(0, 0, this.w, this.h);

        ctx.strokeStyle = "rgba(168,85,247,0.18)";
        ctx.lineWidth = 1;
        for (let x = 0; x < this.w; x += 32) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, this.h); ctx.stroke(); }
        for (let y = 0; y < this.h; y += 32) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(this.w, y); ctx.stroke(); }

        ctx.strokeStyle = this.accent;
        ctx.lineWidth = 2;
        ctx.strokeRect(4, 4, this.w - 8, this.h - 8);

        for (const br of this.bricks) {
            if (!br.alive) continue;
            ctx.fillStyle = br.color;
            ctx.shadowColor = br.color;
            ctx.shadowBlur = 8;
            ctx.beginPath(); ctx.roundRect(br.x, br.y, br.w, br.h, 4); ctx.fill();
        }
        ctx.shadowBlur = 0;

        ctx.fillStyle = "#f8fafc";
        ctx.shadowColor = this.accent; ctx.shadowBlur = 14;
        ctx.beginPath(); ctx.roundRect(this.paddle.x, this.h - 34, this.paddle.w, this.paddle.h, 5); ctx.fill();
        ctx.beginPath(); ctx.arc(this.ball.x, this.ball.y, this.ball.r, 0, Math.PI * 2); ctx.fill();
        ctx.shadowBlur = 0;

        ctx.font = '600 13px "Chakra Petch", monospace';
        ctx.fillStyle = "#c4b5fd";
        ctx.fillText(`SCORE ${this.score}`, 16, this.h - 12);
        ctx.fillText(`LIVES ${"●".repeat(Math.max(0, this.lives))}`, this.w - 105, this.h - 12);

        if (this.ball.stuck || this.lives <= 0 || this.bricks.every(x => !x.alive)) {
            ctx.fillStyle = "rgba(7,6,15,0.72)";
            ctx.fillRect(120, 165, 400, 56);
            ctx.textAlign = "center";
            ctx.font = '600 17px "Chakra Petch", monospace';
            ctx.fillStyle = "#fff";
            const msg = this.lives <= 0 ? "GAME OVER · TAP TO RETRY"
                : this.bricks.every(x => !x.alive) ? `ALL BRICKS CLEARED · ${this.score} PTS · TAP`
                : "MOVE MOUSE / ← → · TAP OR SPACE TO LAUNCH";
            ctx.fillText(msg, 320, 198);
            ctx.textAlign = "left";
        }
    }

    destroy() {
        this.running = false;
        window.removeEventListener("keydown", this.keyDown);
        window.removeEventListener("keyup", this.keyUp);
        this.canvas.removeEventListener("pointermove", this.move);
        this.canvas.removeEventListener("pointerdown", this.click);
    }
}
