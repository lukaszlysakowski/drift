// Drift — a curl-noise field that transports its own history.
// Family: palimpsest / core-samples / second-reading / fold / watershed / interference.

const CS = 2170;
const PAD = Math.round(CS * 0.04);

// Paper: the square piece stays square and is centred on a sheet with the paper's proportions
// (portrait, same width). 'original' is the old 2170 × 2170 square sheet.
const PAPERS = {
    '11x17':  { label: '11×17"',  ratio: 11 / 17 },
    '12x18':  { label: '12×18"',  ratio: 12 / 18 },
    a3:       { label: 'A3',      ratio: 297 / 420 },
    a4:       { label: 'A4',      ratio: 210 / 297 },
    letter:   { label: 'Letter',  ratio: 8.5 / 11 },
    original: { label: 'original (cropped)', ratio: 1 }
};
const PAPER_KEYS = Object.keys(PAPERS);
const PAPER_KEY = 'drift-paper';
let SH = CS;      // sheet height
let OY = 0;       // vertical offset of the square piece on the sheet
let lastPaper = null;

// --- title: plotted in a single-line font as its own pass (ported from the redaction plotter) ---
// Its SVG layer is stroked #aaaaaa so the Plot and Serial Plot pop-ups treat it as the title pass;
// on screen it is drawn #222.
const TITLE_FONTS = [
    { id: 'Consolines', label: 'Consolines' },
    { id: 'ReliefSingleLine', label: 'Relief' },
    { id: 'Apple410', label: 'Apple 410' }
];
const TITLE_COLOR = '#aaaaaa', TITLE_SCREEN_COLOR = '#222222';
const title = { show: true, font: TITLE_FONTS[0].id, sizeMm: 2.5, fromBottom: 2 };
const titleFontCache = {};
let titleFont = null;

async function loadTitleFont(name) {
    name = TITLE_FONTS.some(f => f.id === name) ? name : TITLE_FONTS[0].id;
    try {
        if (!titleFontCache[name]) {
            const resp = await fetch('fonts/' + name + '.svg');
            if (!resp.ok) throw new Error('fonts/' + name + '.svg: HTTP ' + resp.status);
            titleFontCache[name] = parseSVGFont(await resp.text());
        }
        titleFont = titleFontCache[name];
        title.font = name;
        syncTitleControls();
        if (state.paths.length) renderAll();
    } catch (e) {
        console.warn('Title font not loaded:', e.message);
    }
}

// Lets the Plot and Serial Plot pop-ups offer the same font choice.
window.PlotTitleFont = {
    fonts: TITLE_FONTS,
    current: () => title.font,
    set: async (name) => { await loadTitleFont(name); return buildSVG(); }
};

function parseSVGFont(svgText) {
    const doc = new DOMParser().parseFromString(svgText, 'image/svg+xml');
    const font = { glyphs: {}, defaultAdv: 378 };
    const fontEl = doc.querySelector('font');
    if (fontEl) font.defaultAdv = parseFloat(fontEl.getAttribute('horiz-adv-x') || 378);
    for (const g of doc.querySelectorAll('glyph')) {
        const u = g.getAttribute('unicode');
        if (!u || u.length !== 1) continue;
        const adv = parseFloat(g.getAttribute('horiz-adv-x') || font.defaultAdv);
        font.glyphs[u] = { adv, strokes: parseGlyphStrokes(g.getAttribute('d') || '') };
    }
    const H = font.glyphs['H'];   // cap height, measured from H
    if (H && H.strokes.length) {
        const ys = H.strokes.flatMap(st => st.map(p => p.y));
        font.capH = Math.max(...ys) - Math.min(...ys);
    } else font.capH = 700;
    return font;
}

// Full SVG path syntax (absolute and relative M L H V C S Q T Z), so Relief's relative
// commands and shorthand curves load as well.
function parseGlyphStrokes(d) {
    const STEPS = 8;
    const strokes = [];
    const tokens = d.match(/[MmLlHhVvCcSsQqTtZz]|-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) || [];
    let i = 0, cmd = null, x = 0, y = 0, sx = 0, sy = 0, lastCtrl = null, lastCmd = '';
    const num = () => parseFloat(tokens[i++]);
    const isNum = () => i < tokens.length && !/^[a-z]$/i.test(tokens[i]);
    const add = (px, py) => { strokes[strokes.length - 1].push({ x: px, y: py }); };
    const cubic = (x1, y1, x2, y2, x3, y3) => {
        const x0 = x, y0 = y;
        for (let k = 1; k <= STEPS; k++) {
            const t = k / STEPS, a = (1 - t) ** 3, b = 3 * t * (1 - t) ** 2, c = 3 * t * t * (1 - t), e = t ** 3;
            add(a * x0 + b * x1 + c * x2 + e * x3, a * y0 + b * y1 + c * y2 + e * y3);
        }
    };
    while (i < tokens.length) {
        if (/^[a-z]$/i.test(tokens[i])) cmd = tokens[i++];
        else if (cmd === null) { i++; continue; }
        const up = cmd.toUpperCase(), rel = cmd !== up;
        const ox = rel ? x : 0, oy = rel ? y : 0;
        if (up === 'Z') {
            if (strokes.length && strokes[strokes.length - 1].length) add(sx, sy);
            x = sx; y = sy; lastCmd = 'Z'; lastCtrl = null; cmd = null;
            continue;
        }
        if (!isNum()) { cmd = null; continue; }
        if (up === 'M') {
            x = ox + num(); y = oy + num(); sx = x; sy = y;
            strokes.push([{ x, y }]);
            cmd = rel ? 'l' : 'L'; lastCtrl = null; lastCmd = 'M';
            continue;
        }
        if (!strokes.length) strokes.push([{ x, y }]);
        if (up === 'L') { x = ox + num(); y = oy + num(); add(x, y); lastCtrl = null; }
        else if (up === 'H') { x = ox + num(); add(x, y); lastCtrl = null; }
        else if (up === 'V') { y = oy + num(); add(x, y); lastCtrl = null; }
        else if (up === 'C') {
            const x1 = ox + num(), y1 = oy + num(), x2 = ox + num(), y2 = oy + num(), x3 = ox + num(), y3 = oy + num();
            cubic(x1, y1, x2, y2, x3, y3); lastCtrl = [x2, y2]; x = x3; y = y3;
        } else if (up === 'S') {
            const [x1, y1] = lastCtrl && 'CS'.includes(lastCmd) ? [2 * x - lastCtrl[0], 2 * y - lastCtrl[1]] : [x, y];
            const x2 = ox + num(), y2 = oy + num(), x3 = ox + num(), y3 = oy + num();
            cubic(x1, y1, x2, y2, x3, y3); lastCtrl = [x2, y2]; x = x3; y = y3;
        } else if (up === 'Q' || up === 'T') {
            let qx, qy;
            if (up === 'Q') { qx = ox + num(); qy = oy + num(); }
            else [qx, qy] = lastCtrl && 'QT'.includes(lastCmd) ? [2 * x - lastCtrl[0], 2 * y - lastCtrl[1]] : [x, y];
            const x3 = ox + num(), y3 = oy + num();
            cubic(x + 2 / 3 * (qx - x), y + 2 / 3 * (qy - y), x3 + 2 / 3 * (qx - x3), y3 + 2 / 3 * (qy - y3), x3, y3);
            lastCtrl = [qx, qy]; x = x3; y = y3;
        } else { i++; continue; }   // arcs are not used by the bundled fonts
        lastCmd = up;
    }
    return strokes.filter(st => st.length > 1);
}

function titleText() {
    const d = new Date();
    return `Drift · seed ${state.masterSeed} · ${d.getMonth() + 1}.${d.getDate()}.${String(d.getFullYear()).slice(-2)}`;
}

// Canvas px → mm on paper, as the plot pop-ups fit the sheet: 11×17 with a 15 mm margin,
// whichever way round fits larger (within about 1% of A3).
function titleMmPerPx() {
    const long = 431.8 - 30, short = 279.4 - 30;
    return Math.max(Math.min(long / CS, short / SH), Math.min(short / CS, long / SH));
}

// The title as polylines in sheet coordinates, centred, its baseline fromBottom % up the sheet.
function titleStrokes() {
    if (!title.show || !titleFont) return [];
    const capPx = title.sizeMm / titleMmPerPx();
    const k = capPx / titleFont.capH;
    const baseline = SH * (1 - title.fromBottom / 100);
    const adv = ch => titleFont.glyphs[ch] ? titleFont.glyphs[ch].adv : titleFont.defaultAdv * 0.6;
    const raw = [];
    let penX = 0;
    for (const ch of titleText()) {
        if (ch === '·') {   // middle dot: a small diamond at mid-cap height
            const mid = titleFont.capH / 2, r = titleFont.capH * 0.06, cx = penX + adv(ch) * 0.5;
            raw.push([[cx - r, mid], [cx, mid + r], [cx + r, mid], [cx, mid - r], [cx - r, mid]]
                .map(([px, py]) => ({ x: px * k, y: baseline - py * k })));
            penX += adv(ch);
            continue;
        }
        const g = titleFont.glyphs[ch];
        if (g) for (const st of g.strokes) raw.push(st.map(p => ({ x: (penX + p.x) * k, y: baseline - p.y * k })));
        penX += g ? g.adv : titleFont.defaultAdv;
    }
    const xShift = (CS - penX * k) / 2;
    return raw.map(st => st.map(p => ({ x: p.x + xShift, y: p.y })));
}

function applyPaper() {
    const key = PAPER_KEYS[ui.paper];
    // 'original' is the tight crop: the same PAD margin on all four sides, so there is no room
    // for the title. It turns the title off there, and back to how it was on any other paper.
    if (key !== lastPaper) {
        if (key === 'original') { title.showElsewhere = title.show; title.show = false; }
        else if (lastPaper === 'original') title.show = title.showElsewhere !== undefined ? title.showElsewhere : true;
        lastPaper = key;
        syncTitleControls();
    }
    SH = Math.max(CS, Math.round(CS / PAPERS[key].ratio));
    OY = Math.round((SH - CS) / 2);
    if (typeof width !== 'undefined' && width && height !== SH) resizeCanvas(CS, SH);
    try { localStorage.setItem(PAPER_KEY, PAPER_KEYS[ui.paper]); } catch (e) { /* private mode */ }
}
const PAPER = '#F7E6D4';
const INK = '#1A1613';
const RED = '#7C1328'; // darker crimson — Drift's channel accent (family brick-red is #A93B2A)
const DEP_N = 300;                 // deposition grid resolution
const COUNTS = [400, 900, 1600];   // Particle Count: Low / Med / High
const WAVE_CAP = [1, 6, 14];       // Settle: Off / Light / Full

// Task 5: Waves — RK2 advection constants
const DT = 1;
const MAX_STEPS = 400;
const STALL_EPS = 0.4;   // page units/step; below this the path has stalled
const SETTLE_EPS = 0.02;
const MIN_PTS = 2;

const CONTROL_DEFS = [
    { key: 'paper',    label: 'Paper',    opts: Object.values(PAPERS).map(p => p.label), def: 0, setting: true },
    { key: 'scale',    label: 'Scale',    opts: ['Fine', 'Med', 'Broad'],              def: 1 },
    { key: 'strength', label: 'Strength', opts: ['Low', 'Med', 'High'],                def: 1 },
    { key: 'count',    label: 'Count',    opts: ['Low', 'Med', 'High'],                def: 1 },
    { key: 'seeding',  label: 'Seeding',  opts: ['Scattered', 'Edge', 'Clustered'],    def: 0 },
    { key: 'channel',  label: 'Channel',  opts: ['Off', 'Gentle', 'Strong'],           def: 1 },
    { key: 'settle',   label: 'Settle',   opts: ['Off', 'Light', 'Full'],              def: 1 },
    { key: 'wobble',   label: 'Wobble',   opts: ['Off', 'On'],                         def: 0 }
];

const ui = {
    paper: (() => { try { const i = PAPER_KEYS.indexOf(localStorage.getItem(PAPER_KEY)); return i >= 0 ? i : 0; } catch (e) { return 0; } })(),
    scale: 1, strength: 1, count: 1, seeding: 0, channel: 1, settle: 1, wobble: 0 };

const state = {
    masterSeed: 1,
    field: null,          // {scale, strength, octaves, ...} rolled potential params
    dep: null,            // Float32Array DEP_N² deposition accumulator
    depMax: 1,            // current max of dep (for normalization)
    paths: [],            // array of {pts:[{x,y},...], meanD, totalD, cls:0|1}
    channelIdx: -1,       // index into paths of the red main channel
    wavesRun: 0
};

const ctrlButtons = {};

// --- pipeline hooks (filled in by later tasks) ---
const FLOW_SPEED = 6;   // target per-step speed in page units
const CURL_H = 1.5;     // finite-difference step for curl

// Seeded 2-octave value noise — self-contained so canvas and harness agree exactly.
function makeNoise2D(seed) {
    function hash(ix, iy) {
        let h = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 974634167)) | 0;
        h = Math.imul(h ^ (h >>> 13), 1274126177);
        return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
    }
    const smooth = t => t * t * (3 - 2 * t);
    function vnoise(x, y) {
        const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
        const a = hash(ix, iy), b = hash(ix + 1, iy), c = hash(ix, iy + 1), d = hash(ix + 1, iy + 1);
        const u = smooth(fx), v = smooth(fy);
        return a * (1 - u) * (1 - v) + b * u * (1 - v) + c * (1 - u) * v + d * u * v;
    }
    return function fbm(x, y) {
        return (vnoise(x, y) + 0.5 * vnoise(x * 2.07 + 19.3, y * 2.07 + 7.7)) / 1.5;
    };
}

function rollField() {
    // Field Scale → noise feature size (smaller ns = broader features)
    const ns = [0.0034, 0.0022, 0.0013][ui.scale];
    const strength = [0.7, 1.0, 1.45][ui.strength];
    state.field = {
        ns, strength,
        ox: random(1000), oy: random(1000),
        fbm: makeNoise2D(state.masterSeed + 4099)
    };
}

function potential(x, y) {
    const f = state.field;
    // scalar streamfunction ψ; amplitude in page units so curl ~ O(1) before normalization
    return f.fbm(x * f.ns + f.ox, y * f.ns + f.oy) * 900 * f.strength;
}

function baseField(x, y) {
    // v = curl(ψ) = (∂ψ/∂y, −∂ψ/∂x), central differences
    const dpsi_dx = (potential(x + CURL_H, y) - potential(x - CURL_H, y)) / (2 * CURL_H);
    const dpsi_dy = (potential(x, y + CURL_H) - potential(x, y - CURL_H)) / (2 * CURL_H);
    let vx = dpsi_dy, vy = -dpsi_dx;
    const m = Math.hypot(vx, vy);
    if (m < 1e-9) return { vx: 0, vy: 0 };
    return { vx: (vx / m) * FLOW_SPEED, vy: (vy / m) * FLOW_SPEED };
}

// --- Bent field: deposition feedback (slow + divert) ---
const SLOW = 0.7;
const DIVERT = 0.9;
const SLOW_FLOOR = 0.15;

function bentField(x, y) {
    const v = baseField(x, y);
    const fb = [0, 0.5, 1][ui.channel];
    if (fb === 0) return v;
    const d = depAt(x, y);
    if (d <= 0) return v;
    // slow: decelerate in deposited ground, clamped so flow never fully stops
    const s = Math.max(SLOW_FLOOR, 1 - SLOW * fb * d);
    // divert: steer along the density contour (perpendicular to gradient), following trails
    const g = depGrad(x, y);
    const gm = Math.hypot(g.gx, g.gy);
    let tx = 0, ty = 0;
    if (gm > 1e-6) {
        // rot90 of unit gradient: (−gy, gx)
        const ux = -g.gy / gm, uy = g.gx / gm;
        const speed = Math.hypot(v.vx, v.vy);
        tx = DIVERT * fb * d * ux * speed;
        ty = DIVERT * fb * d * uy * speed;
    }
    return { vx: s * v.vx + tx, vy: s * v.vy + ty };
}

// Task 5 wave functions

function inRegion(x, y) {
    return x >= PAD && x <= CS - PAD && y >= PAD && y <= CS - PAD;
}

// Task 6: Classify paths — heavy/light classes + red main channel
const HEAVY_THRESH = 0.28;

function waveStarts(w) {
    const rng = seededRng((state.masterSeed + w * 9161) >>> 0);
    const P = COUNTS[ui.count];
    const span = CS - 2 * PAD;
    const pts = [];
    if (ui.seeding === 0) {
        // Scattered: uniform over the region
        for (let i = 0; i < P; i++) pts.push({ x: PAD + rng() * span, y: PAD + rng() * span });
    } else if (ui.seeding === 1) {
        // Edge: along one rolled border, jittered slightly inward
        const side = Math.floor(rng() * 4);
        for (let i = 0; i < P; i++) {
            const t = rng(), inset = PAD + rng() * span * 0.04;
            if (side === 0) pts.push({ x: PAD + t * span, y: inset });
            else if (side === 1) pts.push({ x: CS - inset, y: PAD + t * span });
            else if (side === 2) pts.push({ x: PAD + t * span, y: CS - inset });
            else pts.push({ x: inset, y: PAD + t * span });
        }
    } else {
        // Clustered: a few rolled Gaussian blobs
        const nBlobs = 2 + Math.floor(rng() * 3);
        const blobs = [];
        for (let b = 0; b < nBlobs; b++) blobs.push({ cx: PAD + rng() * span, cy: PAD + rng() * span, r: span * (0.04 + rng() * 0.06) });
        for (let i = 0; i < P; i++) {
            const b = blobs[Math.floor(rng() * nBlobs)];
            // Box-Muller-ish via two uniforms
            const a = rng() * Math.PI * 2, rad = b.r * Math.sqrt(rng());
            pts.push({ x: b.cx + Math.cos(a) * rad, y: b.cy + Math.sin(a) * rad });
        }
    }
    return pts;
}

// One RK2-midpoint streakline on the current frozen bentField.
function advect(start) {
    const pts = [{ x: start.x, y: start.y }];
    let x = start.x, y = start.y;
    for (let step = 0; step < MAX_STEPS; step++) {
        const k1 = bentField(x, y);
        const mx = x + 0.5 * DT * k1.vx, my = y + 0.5 * DT * k1.vy;
        const k2 = bentField(mx, my);
        const nx = x + DT * k2.vx, ny = y + DT * k2.vy;
        const sp = Math.hypot(nx - x, ny - y);
        if (sp < STALL_EPS) break;
        x = nx; y = ny;
        if (!inRegion(x, y)) { pts.push({ x, y }); break; }
        pts.push({ x, y });
    }
    return pts;
}

function sumArr(a) { let s = 0; for (let i = 0; i < a.length; i++) s += a[i]; return s; }

function runWaves() {
    depReset();
    depNorm();
    state.paths = [];
    const maxWaves = WAVE_CAP[ui.settle];
    state.wavesRun = 0;
    for (let w = 0; w < maxWaves; w++) {
        // snapshot deposition before this wave for settle delta
        const before = state.dep.slice();
        // Phase 1: advect ALL particles on the frozen field (no splatting yet)
        const starts = waveStarts(w);
        const wavePaths = [];
        for (const s of starts) {
            const path = advect(s);
            if (path.length >= MIN_PTS) wavePaths.push(path);
        }
        // Phase 2: record + splat all paths, THEN smooth/normalize for the next wave
        for (const path of wavePaths) {
            state.paths.push({ pts: path, meanD: 0, totalD: 0, cls: 0 });
            for (const p of path) depSplat(p.x, p.y);
        }
        depSmooth();
        depNorm();
        state.wavesRun = w + 1;
        // settle delta vs before
        const afterSum = sumArr(state.dep);
        let diff = 0;
        for (let i = 0; i < state.dep.length; i++) diff += Math.abs(state.dep[i] - before[i]);
        const delta = diff / Math.max(afterSum, 1e-9);
        if (w > 0 && delta < SETTLE_EPS) break;
    }
}
function classifyPaths() {
    // The red main channel is the dense path that also SPANS the page — the trunk the flow
    // carved, not a curl trapped in a single dense vortex. Score = meanD · bbox-diagonal:
    // meanD demands it be a channel; the spatial span demands it actually go somewhere, so a
    // tight high-density loop (large totalD, tiny extent) can't win over a long dense trunk.
    let bestIdx = -1, bestScore = -1;
    for (let i = 0; i < state.paths.length; i++) {
        const p = state.paths[i];
        let sum = 0, minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        for (const v of p.pts) {
            sum += depAt(v.x, v.y);
            if (v.x < minX) minX = v.x; if (v.x > maxX) maxX = v.x;
            if (v.y < minY) minY = v.y; if (v.y > maxY) maxY = v.y;
        }
        p.totalD = sum;
        p.meanD = p.pts.length ? sum / p.pts.length : 0;
        p.cls = p.meanD >= HEAVY_THRESH ? 1 : 0;
        const span = p.pts.length ? Math.hypot(maxX - minX, maxY - minY) : 0;
        const score = p.meanD * span;
        if (score > bestScore) { bestScore = score; bestIdx = i; }
    }
    state.channelIdx = bestIdx;
}

function regenerate(newSeed) {
    if (newSeed) state.masterSeed = Math.floor(Math.random() * 1e9);
    applyPaper();
    updateSeedDisplay();
    randomSeed(state.masterSeed);
    rollField();
    runWaves();
    classifyPaths();
    renderAll();
}

// Small deterministic PRNG (mulberry32) for per-wave randomness — independent of p5's RNG.
function seededRng(seed) {
    let a = seed >>> 0;
    return function () {
        a |= 0; a = (a + 0x6D2B79F5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function wobblePts(pts) {
    if (!ui.wobble) return pts;
    randomSeed(pts[0].x * 0.01 + 50);
    return pts.map(p => ({ x: p.x + random(-1.2, 1.2), y: p.y + random(-1.2, 1.2) }));
}

// --- Deposition grid: splat, smooth, normalize, sample ---
const DEP_AMOUNT = 1;

function pageToGrid(x, y) {
    const span = CS - 2 * PAD;
    return { gx: ((x - PAD) / span) * DEP_N, gy: ((y - PAD) / span) * DEP_N };
}

function depReset() {
    state.dep = new Float32Array(DEP_N * DEP_N);
    state.depMax = 1;
}

function depSplat(x, y) {
    const { gx, gy } = pageToGrid(x, y);
    const ix = Math.floor(gx), iy = Math.floor(gy);
    if (ix < 0 || iy < 0 || ix >= DEP_N - 1 || iy >= DEP_N - 1) return;
    const fx = gx - ix, fy = gy - iy;
    const d = state.dep;
    d[iy * DEP_N + ix]         += DEP_AMOUNT * (1 - fx) * (1 - fy);
    d[iy * DEP_N + ix + 1]     += DEP_AMOUNT * fx * (1 - fy);
    d[(iy + 1) * DEP_N + ix]   += DEP_AMOUNT * (1 - fx) * fy;
    d[(iy + 1) * DEP_N + ix + 1] += DEP_AMOUNT * fx * fy;
}

function depSmooth() {
    const d = state.dep, n = DEP_N;
    const tmp = new Float32Array(n * n);
    // horizontal pass
    for (let y = 0; y < n; y++) {
        for (let x = 0; x < n; x++) {
            const l = x > 0 ? d[y * n + x - 1] : d[y * n + x];
            const r = x < n - 1 ? d[y * n + x + 1] : d[y * n + x];
            tmp[y * n + x] = (l + 2 * d[y * n + x] + r) / 4;
        }
    }
    // vertical pass
    for (let y = 0; y < n; y++) {
        for (let x = 0; x < n; x++) {
            const u = y > 0 ? tmp[(y - 1) * n + x] : tmp[y * n + x];
            const dn = y < n - 1 ? tmp[(y + 1) * n + x] : tmp[y * n + x];
            d[y * n + x] = (u + 2 * tmp[y * n + x] + dn) / 4;
        }
    }
}

function depNorm() {
    let m = 0;
    const d = state.dep;
    for (let i = 0; i < d.length; i++) if (d[i] > m) m = d[i];
    state.depMax = m > 1e-9 ? m : 1;
}

function depAt(x, y) {
    const { gx, gy } = pageToGrid(x, y);
    const ix = Math.floor(gx), iy = Math.floor(gy);
    if (ix < 0 || iy < 0 || ix >= DEP_N - 1 || iy >= DEP_N - 1) return 0;
    const fx = gx - ix, fy = gy - iy;
    const d = state.dep, n = DEP_N;
    const v = d[iy * n + ix] * (1 - fx) * (1 - fy) + d[iy * n + ix + 1] * fx * (1 - fy) +
        d[(iy + 1) * n + ix] * (1 - fx) * fy + d[(iy + 1) * n + ix + 1] * fx * fy;
    return v / state.depMax;
}

function depGrad(x, y) {
    const span = CS - 2 * PAD;
    const h = span / DEP_N; // one cell in page units
    return {
        gx: (depAt(x + h, y) - depAt(x - h, y)) / (2 * h),
        gy: (depAt(x, y + h) - depAt(x, y - h)) / (2 * h)
    };
}

function drawPoly(pts) {
    const w = wobblePts(pts);
    beginShape();
    for (const p of w) vertex(p.x, p.y);
    endShape();
}

function signatureText() {
    const d = new Date();
    const p2 = n => String(n).padStart(2, '0');
    return `Drift · seed ${state.masterSeed} · ${state.wavesRun} waves · ${state.paths.length} paths  ` +
        `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}`;
}

function renderAll() {
    background(PAPER);
    push();
    translate(0, OY);   // the square piece sits centred on the paper-shaped sheet
    noFill();
    // streaks light then heavy (index-based so the channel exclusion is O(1), not indexOf)
    stroke(INK);
    strokeWeight(0.9);
    for (let i = 0; i < state.paths.length; i++) {
        if (i === state.channelIdx) continue;
        if (state.paths[i].cls === 0) drawPoly(state.paths[i].pts);
    }
    strokeWeight(1.6);
    for (let i = 0; i < state.paths.length; i++) {
        if (i === state.channelIdx) continue;
        if (state.paths[i].cls === 1) drawPoly(state.paths[i].pts);
    }
    // red main channel
    if (state.channelIdx >= 0 && state.paths[state.channelIdx]) {
        stroke(RED);
        strokeWeight(3.8);
        drawPoly(state.paths[state.channelIdx].pts);
    }
    // border
    stroke(INK);
    strokeWeight(2.2);
    rect(PAD, PAD, CS - 2 * PAD, CS - 2 * PAD);
    pop();
    // title (sheet coordinates)
    stroke(TITLE_SCREEN_COLOR);
    strokeWeight(1.2);
    noFill();
    for (const st of titleStrokes()) {
        beginShape();
        for (const p of st) vertex(p.x, p.y);
        endShape();
    }
}

function syncControlButtons() {
    for (const def of CONTROL_DEFS) {
        if (ctrlButtons[def.key]) ctrlButtons[def.key].value = String(ui[def.key]);
    }
}

function randomizeAll() {
    for (const def of CONTROL_DEFS) {
        if (def.key === 'wobble' || def.setting) continue;   // paper is a setting, not part of the piece
        ui[def.key] = Math.floor(Math.random() * def.opts.length);
    }
    syncControlButtons();
    regenerate(true);
}

function setupControls() {
    const panel = document.getElementById('controls');
    for (const def of CONTROL_DEFS) {
        const row = document.createElement('div');
        row.className = 'ctrl';
        const lab = document.createElement('span');
        lab.className = 'ctrl-name';
        lab.textContent = def.label;
        const btn = document.createElement('select');   // a dropdown of the setting's options
        btn.className = 'ctrl-val ctrl-select';
        btn.setAttribute('aria-label', def.label);
        def.opts.forEach((o, i) => btn.add(new Option(o, String(i))));
        btn.value = String(ui[def.key]);
        btn.addEventListener('change', () => {
            ui[def.key] = +btn.value;
            regenerate(false);
        });
        ctrlButtons[def.key] = btn;
        row.appendChild(lab);
        row.appendChild(btn);
        panel.appendChild(row);
    }
    document.getElementById('btn-random').addEventListener('click', randomizeAll);
    document.getElementById('btn-refresh').addEventListener('click', () => regenerate(true));
    document.getElementById('btn-svg').addEventListener('click', () => exportSVG());
    document.getElementById('btn-png').addEventListener('click', () => exportPNG(1));
    document.getElementById('btn-png4').addEventListener('click', () => exportPNG(4));
    setupPresets();
    setupTitleControls();
}

// Title section of the sidebar: show, font, cap height (mm on paper), distance from the bottom.
// These only re-draw; they never re-run the simulation.
const titleCtrl = {};
function setupTitleControls() {
    const panel = document.getElementById('controls');
    const head = document.createElement('div');
    head.className = 'title-head';
    head.textContent = 'Title (second pass)';
    panel.appendChild(head);
    const row = (label, el) => {
        const r = document.createElement('div');
        r.className = 'ctrl';
        const lab = document.createElement('span');
        lab.className = 'ctrl-name';
        lab.textContent = label;
        r.appendChild(lab); r.appendChild(el);
        panel.appendChild(r);
        return r;
    };
    const showBtn = document.createElement('select');
    showBtn.className = 'ctrl-val ctrl-select';
    showBtn.setAttribute('aria-label', 'Show title');
    showBtn.add(new Option('On', 'on')); showBtn.add(new Option('Off', 'off'));
    showBtn.addEventListener('change', () => { title.show = showBtn.value === 'on'; syncTitleControls(); renderAll(); });
    row('Show', showBtn);
    const fontBtn = document.createElement('select');
    fontBtn.className = 'ctrl-val ctrl-select';
    fontBtn.setAttribute('aria-label', 'Title font');
    TITLE_FONTS.forEach(f => fontBtn.add(new Option(f.label, f.id)));
    fontBtn.addEventListener('change', () => loadTitleFont(fontBtn.value));
    row('Font', fontBtn);
    const slider = (label, key, min, max, step, unit) => {
        const wrap = document.createElement('span');
        wrap.className = 'title-range';
        const input = document.createElement('input');
        Object.assign(input, { type: 'range', min, max, step });
        const val = document.createElement('span');
        val.className = 'ctrl-val';
        input.addEventListener('input', () => { title[key] = +input.value; syncTitleControls(); renderAll(); });
        wrap.appendChild(input); wrap.appendChild(val);
        row(label, wrap);
        return { input, val, unit };
    };
    Object.assign(titleCtrl, {
        showBtn, fontBtn,
        size: slider('Cap height', 'sizeMm', 1.5, 6, 0.1, ' mm'),
        bottom: slider('From bottom', 'fromBottom', 0.5, 30, 0.5, '%')
    });
    syncTitleControls();
}

function syncTitleControls() {
    if (!titleCtrl.showBtn) return;
    titleCtrl.showBtn.value = title.show ? 'on' : 'off';
    titleCtrl.fontBtn.value = title.font;
    for (const [c, key] of [[titleCtrl.size, 'sizeMm'], [titleCtrl.bottom, 'fromBottom']]) {
        c.input.value = title[key];
        c.val.textContent = title[key] + c.unit;
    }
}

// --- presets: seed + settings, saved by name (same scheme as Gather and the redaction plotter) ---
// Stored in localStorage under PRESETS_KEY as { name: preset }. Settings are kept by their option
// labels (e.g. "Broad"), not indexes, so a preset still loads if an option list is reordered.
const PRESETS_KEY = 'driftPresets';

function readPresets() {
    try { return JSON.parse(localStorage.getItem(PRESETS_KEY) || '{}') || {}; } catch (e) { return {}; }
}
function writePresets(p) {
    try { localStorage.setItem(PRESETS_KEY, JSON.stringify(p)); } catch (e) { alert('Could not save presets: ' + e.message); }
}

function getPreset() {
    const settings = {};
    for (const def of CONTROL_DEFS) if (def.key !== 'paper') settings[def.key] = def.opts[ui[def.key]];
    const { showElsewhere, ...t } = title;
    return { seed: state.masterSeed, paper: PAPER_KEYS[ui.paper], settings, title: t };
}

function applyPreset(p) {
    if (!p || typeof p !== 'object') return false;
    if (p.paper && PAPERS[p.paper]) ui.paper = PAPER_KEYS.indexOf(p.paper);
    if (p.title) { lastPaper = PAPER_KEYS[ui.paper]; title.showElsewhere = undefined; }   // the preset's own title settings win
    for (const def of CONTROL_DEFS) {
        const v = p.settings && p.settings[def.key];
        const i = def.opts.indexOf(v);
        if (i >= 0) ui[def.key] = i;
    }
    syncControlButtons();
    if (p.title && typeof p.title === 'object') {
        if (typeof p.title.show === 'boolean') title.show = p.title.show;
        if (Number.isFinite(+p.title.sizeMm)) title.sizeMm = +p.title.sizeMm;
        if (Number.isFinite(+p.title.fromBottom)) title.fromBottom = +p.title.fromBottom;
        if (p.title.font && p.title.font !== title.font) loadTitleFont(p.title.font);
        syncTitleControls();
    }
    if (Number.isFinite(+p.seed)) state.masterSeed = +p.seed;
    regenerate(false);   // keeps the preset's seed
    return true;
}

function updatePresetDropdown(selected) {
    const sel = document.getElementById('savedPresets');
    sel.innerHTML = '<option value="">load preset…</option>';
    for (const name of Object.keys(readPresets())) {
        const o = document.createElement('option');
        o.value = name; o.textContent = name;
        sel.appendChild(o);
    }
    sel.value = selected || '';
}

// Default preset name: the piece's title and seed plus the time saved,
// e.g. "Drift · seed 535456057 · 2026-12-13 20:26".
function presetName() {
    const d = new Date(), p2 = n => String(n).padStart(2, '0');
    return `Drift · seed ${state.masterSeed} · ${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}`;
}

function updateSeedDisplay() {
    const el = document.getElementById('seedDisplay');
    if (el) el.textContent = state.masterSeed;
}

function downloadBlob(blob, filename) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function setupPresets() {
    const sel = document.getElementById('savedPresets');
    document.getElementById('btn-preset-save').addEventListener('click', () => {
        const name = prompt('Name for this preset:', presetName());
        if (!name) return;
        const all = readPresets();
        if (all[name] && !confirm(`Replace the preset "${name}"?`)) return;
        all[name] = getPreset();
        writePresets(all);
        updatePresetDropdown(name);
    });
    sel.addEventListener('change', () => {
        const p = readPresets()[sel.value];
        if (p) applyPreset(p);
    });
    document.getElementById('btn-preset-delete').addEventListener('click', () => {
        const name = sel.value;
        if (!name) { alert('Select a preset to delete first.'); return; }
        if (!confirm(`Delete the preset "${name}"?`)) return;
        const all = readPresets();
        delete all[name];
        writePresets(all);
        updatePresetDropdown();
    });
    document.getElementById('btn-preset-export').addEventListener('click', () => {
        const all = readPresets();
        if (!Object.keys(all).length) { alert('No presets to export yet. Save one first.'); return; }
        downloadBlob(new Blob([JSON.stringify(all, null, 2)], { type: 'application/json' }), `Drift_presets_${Date.now()}.json`);
    });
    const file = document.getElementById('presetFile');
    document.getElementById('btn-preset-import').addEventListener('click', () => file.click());
    file.addEventListener('change', (e) => {
        const f = e.target.files[0];
        if (!f) return;
        const reader = new FileReader();
        reader.onload = () => {
            try {
                const imported = JSON.parse(reader.result);
                if (!imported || typeof imported !== 'object' || Array.isArray(imported)) throw new Error('not a presets file');
                const all = readPresets();
                let count = 0;
                for (const name of Object.keys(imported)) {
                    const p = imported[name];
                    if (!p || typeof p !== 'object' || !('seed' in p)) continue;
                    let finalName = name;
                    while (all[finalName]) finalName += ' (imported)';
                    all[finalName] = p;
                    count++;
                }
                writePresets(all);
                updatePresetDropdown();
                alert(`Imported ${count} preset(s).`);
            } catch (err) {
                alert('Could not import: the file is not a Drift presets file.');
            }
        };
        reader.readAsText(f);
        e.target.value = '';   // so the same file can be imported again
    });
    updatePresetDropdown();
}

// Task 7: SVG pen passes + PNG export
function polyToPath(pts) {
    const w = wobblePts(pts);
    let d = `M ${w[0].x.toFixed(2)} ${(w[0].y + OY).toFixed(2)}`;
    for (let i = 1; i < w.length; i++) d += ` L ${w[i].x.toFixed(2)} ${(w[i].y + OY).toFixed(2)}`;
    return d;
}

function svgPass(label, color, weight, paths) {
    if (!paths.length) return '';
    let s = `  <g id="${label}" inkscape:groupmode="layer" inkscape:label="${label}" ` +
        `stroke="${color}" stroke-width="${weight}" fill="none" ` +
        `stroke-linecap="round" stroke-linejoin="round">\n`;
    for (const d of paths) s += `    <path d="${d}"/>\n`;
    s += '  </g>\n';
    return s;
}

function buildSVG() {
    const lightPaths = [], heavyPaths = [];
    let channelPath = null;
    for (let i = 0; i < state.paths.length; i++) {
        const p = state.paths[i];
        if (i === state.channelIdx) { channelPath = polyToPath(p.pts); continue; }
        (p.cls === 1 ? heavyPaths : lightPaths).push(polyToPath(p.pts));
    }
    const t = PAD + OY, b = CS - PAD + OY;
    const borderPath = `M ${PAD} ${t} L ${CS - PAD} ${t} L ${CS - PAD} ${b} ` +
        `L ${PAD} ${b} L ${PAD} ${t}`;
    let s = '<?xml version="1.0" encoding="UTF-8"?>\n' +
        `<svg xmlns="http://www.w3.org/2000/svg" ` +
        `xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" ` +
        `width="${CS}" height="${SH}" viewBox="0 0 ${CS} ${SH}">\n`;
    s += `  <rect width="${CS}" height="${SH}" fill="${PAPER}"/>\n`;
    s += svgPass('Border', INK, 0.9, [borderPath]);
    s += svgPass('Streaks-light', INK, 0.4, lightPaths);
    s += svgPass('Streaks-heavy', INK, 0.8, heavyPaths);
    s += svgPass('Channel', RED, 1.7, channelPath ? [channelPath] : []);
    const titlePaths = titleStrokes().map(st =>
        'M ' + st.map(p => `${p.x.toFixed(2)} ${p.y.toFixed(2)}`).join(' L '));
    s += svgPass('Title', TITLE_COLOR, 0.5, titlePaths);
    s += '</svg>\n';
    return s;
}

function exportSVG() {
    const blob = new Blob([buildSVG()], { type: 'image/svg+xml' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `drift-seed${state.masterSeed}.svg`;
    a.click();
    URL.revokeObjectURL(a.href);
}

function exportPNG(scale) {
    pixelDensity(scale);
    renderAll();
    saveCanvas(`drift-seed${state.masterSeed}-${scale}x`, 'png');
    pixelDensity(1);
    renderAll();
}

function setup() {
    applyPaper();
    const c = createCanvas(CS, SH);
    c.parent('canvas-container');
    pixelDensity(1);
    noLoop();
    setupControls();
    regenerate(true);
    loadTitleFont(title.font);
}

function draw() {}

function mousePressed() {
    if (mouseX >= 0 && mouseX <= CS && mouseY >= 0 && mouseY <= SH) regenerate(true);
}
