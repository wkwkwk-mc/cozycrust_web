import { Sprites } from './assets';

const DOUGH_RADIUS_NORM = 0.83;
const GRID_SIZE = 20;

const SAMPLE_POINTS = (() => {
    const pts = [];
    const rSq = DOUGH_RADIUS_NORM * DOUGH_RADIUS_NORM;
    for (let x = 0; x < GRID_SIZE; x++) {
        for (let y = 0; y < GRID_SIZE; y++) {
            const px = -DOUGH_RADIUS_NORM + (x / (GRID_SIZE - 1)) * (DOUGH_RADIUS_NORM * 2);
            const py = -DOUGH_RADIUS_NORM + (y / (GRID_SIZE - 1)) * (DOUGH_RADIUS_NORM * 2);
            if (px * px + py * py <= rSq) {
                pts.push([px, py]);
            }
        }
    }
    return pts;
})();

export class CoverageSampler {
    constructor() {
        this.covered = new Uint8Array(SAMPLE_POINTS.length);
        this.coveredCount = 0;
    }

    get fraction() {
        return SAMPLE_POINTS.length ? this.coveredCount / SAMPLE_POINTS.length : 0;
    }

    clear() {
        this.covered.fill(0);
        this.coveredCount = 0;
    }

    add(pt, radius) {
        const rSq = radius * radius;
        const sx = pt.dx;
        const sy = pt.dy;
        for (let i = 0; i < SAMPLE_POINTS.length; i++) {
            if (this.covered[i] !== 0) continue;
            const [px, py] = SAMPLE_POINTS[i];
            const dx = px - sx;
            const dy = py - sy;
            if (dx * dx + dy * dy <= rSq) {
                this.covered[i] = 1;
                this.coveredCount++;
            }
        }
    }
}

const GRAIN_UNITS = Array.from({ length: 28 }, (_, i) => {
    const a = i * 2.39996;
    const d = 0.14 + (i % 7) * 0.115;
    return { dx: Math.cos(a) * d, dy: Math.sin(a) * d };
});

const BLISTER_UNITS = Array.from({ length: 16 }, (_, i) => {
    const angle = i * ((2 * Math.PI) / 16) + 0.18;
    const dist = 0.89 + (i % 3) * 0.028;
    return { dx: Math.cos(angle) * dist, dy: Math.sin(angle) * dist };
});

const SHRED_OFFSETS = Array.from({ length: 128 }, (_, idx) => {
    const ang = (idx * 1.19) % (Math.PI * 2);
    const offA = (idx * 2.41) % (Math.PI * 2);
    const dist = 0.10 + ((idx * 17) % 66) * 0.01;
    const x0 = Math.cos(offA) * dist;
    const y0 = Math.sin(offA) * dist;
    const len = 0.28 + (idx % 3) * 0.09;
    return [x0, y0, x0 + Math.cos(ang) * len, y0 + Math.sin(ang) * len];
});

function hexToRgb(hex) {
    const h = hex.replace('#', '');
    return [
        parseInt(h.slice(0, 2), 16),
        parseInt(h.slice(2, 4), 16),
        parseInt(h.slice(4, 6), 16),
    ];
}

function lerpColor(hexA, hexB, t, alpha = 1) {
    const k = Math.min(1, Math.max(0, t));
    const [r1, g1, b1] = hexToRgb(hexA);
    const [r2, g2, b2] = hexToRgb(hexB);
    const r = Math.round(r1 + (r2 - r1) * k);
    const g = Math.round(g1 + (g2 - g1) * k);
    const b = Math.round(b1 + (b2 - b1) * k);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

const BOX_PALETTES = {
    box_pink: ['#F9CBD8', '#F3B2C5', '#D67E9A', '#FFF3F7'],
    box_sage: ['#BDE0CD', '#9AC8AF', '#568971', '#F3FBF6'],
    box_gold: ['#F9DDA2', '#EFCA7B', '#C98D32', '#FFFCF0'],
    box_checkered: ['#F9EFE4', '#E67D65', '#D25642', '#FFFAF2'],
    box_terracotta: ['#E48C6E', '#C9684B', '#F3CC8B', '#FDF2E9'],
    box_coastal: ['#A9D3E8', '#7CB4D2', '#3E789B', '#F2FAFE'],
    box_lavender: ['#DCCDF2', '#BFA8E0', '#8368B1', '#F9F6FE'],
    box_botanical: ['#C8D9B5', '#A2BA89', '#5B7A46', '#F5F9F0'],
    box_midnight: ['#475473', '#323C55', '#F3CC8B', '#E6ECF7'],
    box_royal: ['#8E3B4F', '#6B2738', '#F2C86E', '#FAF0F2'],
    default: ['#E7C49E', '#D4A879', '#E07A5F', '#F7E7D2'],
};

function drawRoundRect(ctx, x, y, w, h, r) {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, radius);
}

export function drawPizzaBoard(ctx, size, state) {
    const cx = size / 2;
    const cy = size / 2;
    const radius = size * 0.43;

    ctx.save();
    if (state.scaleX !== undefined && state.scaleY !== undefined) {
        ctx.translate(cx, cy + (state.offsetY || 0));
        ctx.scale(state.scaleX, state.scaleY);
        ctx.translate(-cx, -cy);
    }

    if (state.boxMode) {
        drawBoxLayer(ctx, size, state.boxId, 0, 0, true);
    }

    if (state.showBoardMat) {
        const matR = radius * 1.13;
        ctx.fillStyle = 'rgba(43, 45, 66, 0.2)';
        ctx.beginPath();
        ctx.arc(cx, cy + 7, matR + 2, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#FAF3E6';
        ctx.beginPath();
        ctx.arc(cx, cy, matR, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = '#8A6B52';
        ctx.lineWidth = 2.2;
        ctx.stroke();

        ctx.strokeStyle = '#E6D5BC';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(cx, cy, matR * 0.94, 0, Math.PI * 2);
        ctx.stroke();
    }

    ctx.fillStyle = 'rgba(43, 45, 66, 0.16)';
    ctx.beginPath();
    ctx.arc(cx, cy + 5, radius + 3, 0, Math.PI * 2);
    ctx.fill();

    const rawHex = state.dough === 'wheat' ? '#D4AD80' : '#F2DFC4';
    const bp = state.bakeProgress || 0;
    let crustColor;
    if (bp <= 0.72) {
        crustColor = lerpColor(rawHex, '#D8974A', bp / 0.72);
    } else if (bp <= 0.94) {
        crustColor = lerpColor('#D8974A', '#B56C2C', (bp - 0.72) / 0.22);
    } else {
        crustColor = lerpColor('#B56C2C', '#4B3228', (bp - 0.94) / 0.06);
    }

    const crustHex = (() => {
        if (bp <= 0.72) {
            const [r1, g1, b1] = hexToRgb(rawHex);
            const [r2, g2, b2] = hexToRgb('#D8974A');
            const k = Math.min(1, Math.max(0, bp / 0.72));
            return '#' + [r1 + (r2 - r1) * k, g1 + (g2 - g1) * k, b1 + (b2 - b1) * k].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
        }
        if (bp <= 0.94) {
            const [r1, g1, b1] = hexToRgb('#D8974A');
            const [r2, g2, b2] = hexToRgb('#B56C2C');
            const k = Math.min(1, Math.max(0, (bp - 0.72) / 0.22));
            return '#' + [r1 + (r2 - r1) * k, g1 + (g2 - g1) * k, b1 + (b2 - b1) * k].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
        }
        const [r1, g1, b1] = hexToRgb('#B56C2C');
        const [r2, g2, b2] = hexToRgb('#4B3228');
        const k = Math.min(1, Math.max(0, (bp - 0.94) / 0.06));
        return '#' + [r1 + (r2 - r1) * k, g1 + (g2 - g1) * k, b1 + (b2 - b1) * k].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
    })();

    ctx.fillStyle = crustColor;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = lerpColor(crustHex, '#FAF4EA', 0.26, 0.72);
    ctx.lineWidth = radius * 0.075;
    ctx.beginPath();
    ctx.arc(cx, cy, radius * 0.925, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = lerpColor(crustHex, '#FAF4EA', 0.32);
    ctx.beginPath();
    ctx.arc(cx, cy, radius * 0.855, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = state.dough === 'wheat' ? 'rgba(139, 94, 52, 0.36)' : 'rgba(255, 255, 255, 0.34)';
    const grainR = radius * (state.dough === 'wheat' ? 0.014 : 0.018);
    for (const u of GRAIN_UNITS) {
        ctx.beginPath();
        ctx.arc(cx + u.dx * radius, cy + u.dy * radius, grainR, 0, Math.PI * 2);
        ctx.fill();
    }

    ctx.strokeStyle = '#3A2E34';
    ctx.lineWidth = 3.0;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = lerpColor(crustHex, '#3A2E34', 0.32);
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(cx, cy, radius * 0.855, 0, Math.PI * 2);
    ctx.stroke();

    if (bp > 0.45) {
        const blisterAlpha = Math.min(0.88, Math.max(0, (bp - 0.45) / 0.55));
        for (let i = 0; i < BLISTER_UNITS.length; i++) {
            const u = BLISTER_UNITS[i];
            ctx.fillStyle = i % 2 === 0
                ? `rgba(75, 50, 40, ${blisterAlpha * 0.52})`
                : `rgba(159, 88, 32, ${blisterAlpha * 0.50})`;
            ctx.beginPath();
            ctx.arc(cx + u.dx * radius, cy + u.dy * radius, radius * (0.022 + (i % 2) * 0.012), 0, Math.PI * 2);
            ctx.fill();
        }
    }

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, radius * 0.835, 0, Math.PI * 2);
    ctx.clip();

    if (state.sauce !== 'none' && state.sauceStrokes.length > 0) {
        paintDynamicSauce(ctx, cx, cy, radius, state);
    }
    if (state.cheeseStrokes.length > 0) {
        paintDynamicCheese(ctx, cx, cy, radius, state);
    }

    if (state.showZoneGuides) {
        ctx.strokeStyle = 'rgba(58, 46, 52, 0.28)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(cx, cy - radius);
        ctx.lineTo(cx, cy + radius);
        ctx.moveTo(cx - radius, cy);
        ctx.lineTo(cx + radius, cy);
        ctx.stroke();
    }
    ctx.restore();

    const topRadius = size * 0.45;
    const spriteSize = Math.max(24, size * 0.135);
    for (const t of state.toppings) {
        const img = Sprites.get(`assets/images/ingredients/${t.toppingId}.webp`);
        if (!img) continue;
        const tx = cx + t.nx * topRadius;
        const ty = cy + t.ny * topRadius;
        ctx.save();
        ctx.translate(tx, ty);
        ctx.rotate(t.rotation || 0);
        ctx.drawImage(img, -spriteSize / 2, -spriteSize / 2, spriteSize, spriteSize);
        ctx.restore();
    }

    if (bp > 0.72) {
        const roastAlpha = Math.min(0.38, (bp - 0.72) * 1.12);
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, radius * 0.84, 0, Math.PI * 2);
        ctx.clip();
        ctx.fillStyle = `rgba(68, 34, 16, ${roastAlpha})`;
        ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
        ctx.restore();
    }

    if (state.drawSlices) {
        drawSliceOverlay(ctx, size, state);
    }

    if (state.boxMode && state.lidCloseProgress > 0.01) {
        drawBoxLayer(ctx, size, state.boxId, state.lidCloseProgress, state.stampPop || 0, false);
    }

    for (const p of state.particles || []) {
        const alpha = Math.min(1, Math.max(0, p.life / p.maxLife)) * 0.65;
        ctx.fillStyle = p.color;
        ctx.globalAlpha = alpha;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
        ctx.fill();
    }
    ctx.globalAlpha = 1;

    ctx.restore();
}

function paintDynamicSauce(ctx, cx, cy, radius, state) {
    const bakeDarken = Math.min(0.45, Math.max(0, ((state.bakeProgress || 0) - 0.55) * 0.9));
    let baseColor;
    let deepRgb;
    let fleckRgb;
    let sheenRgb;

    if (state.sauce === 'tomato') {
        baseColor = lerpColor('#D1493B', '#A62F24', bakeDarken, 0.93);
        deepRgb = '166, 47, 36';
        fleckRgb = '71, 107, 56';
        sheenRgb = '255, 143, 122';
    } else if (state.sauce === 'pesto') {
        baseColor = lerpColor('#5A9A4E', '#3B7334', bakeDarken, 0.93);
        deepRgb = '59, 115, 52';
        fleckRgb = '235, 217, 168';
        sheenRgb = '158, 212, 130';
    } else if (state.sauce === 'whiteGarlic') {
        baseColor = lerpColor('#F7EFE0', '#E7C78C', bakeDarken, 0.93);
        deepRgb = '228, 211, 181';
        fleckRgb = '93, 143, 119';
        sheenRgb = '255, 255, 255';
    } else {
        return;
    }

    const r = radius * (state.brushRadiusNorm || 0.24);
    const strokes = state.sauceStrokes;

    ctx.fillStyle = baseColor;
    for (let i = 0; i < strokes.length; i++) {
        const pt = strokes[i];
        const px = cx + pt.dx * radius;
        const py = cy + pt.dy * radius;
        const wobble = 0.94 + ((i * 37) % 14) * 0.01;
        ctx.beginPath();
        ctx.arc(px, py, r * wobble, 0, Math.PI * 2);
        ctx.fill();
        if (i % 2 === 0) {
            ctx.beginPath();
            ctx.ellipse(px + r * 0.16, py - r * 0.1, r * 0.725, r * 0.575, 0, 0, Math.PI * 2);
            ctx.fill();
        }
    }

    for (let i = 0; i < strokes.length; i += 2) {
        const pt = strokes[i];
        const px = cx + pt.dx * radius;
        const py = cy + pt.dy * radius;
        const ang = (i * 1.7) % (Math.PI * 2);

        ctx.strokeStyle = `rgba(${deepRgb}, 0.30)`;
        ctx.lineWidth = Math.max(2.2, r * 0.14);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(px, py, r * 0.56, ang, ang + 1.55);
        ctx.stroke();

        ctx.fillStyle = `rgba(${deepRgb}, 0.46)`;
        ctx.beginPath();
        ctx.arc(px + Math.cos(ang + 1.1) * r * 0.36, py + Math.sin(ang + 1.1) * r * 0.36, r * 0.13, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = `rgba(${fleckRgb}, 0.80)`;
        ctx.beginPath();
        ctx.arc(px + Math.cos(ang + 2.4) * r * 0.42, py + Math.sin(ang + 2.4) * r * 0.42, Math.max(1.8, r * 0.075), 0, Math.PI * 2);
        ctx.fill();

        if (i % 4 === 0) {
            ctx.fillStyle = `rgba(${sheenRgb}, 0.28)`;
            ctx.beginPath();
            ctx.ellipse(px - r * 0.24, py - r * 0.22, r * 0.17, r * 0.08, 0, 0, Math.PI * 2);
            ctx.fill();
        }
    }
}

function paintDynamicCheese(ctx, cx, cy, radius, state) {
    const bp = state.bakeProgress || 0;
    const meltFactor = Math.min(1, Math.max(0, (bp - 0.16) / 0.60));
    const r = radius * ((state.brushRadiusNorm || 0.24) * 0.82);

    const baseAlpha = 0.24 + meltFactor * 0.56;
    const puddleColor = lerpColor('#FFF4CC', '#F6CB65', meltFactor, baseAlpha);
    const pocketRim = lerpColor('#E7BD64', '#D68D34', meltFactor, 0.24 * meltFactor);
    const glossColor = `rgba(255, 251, 232, ${0.40 * meltFactor})`;

    const strokes = state.cheeseStrokes;
    const lobeScale = 0.54 + meltFactor * 0.26;

    for (let i = 0; i < strokes.length; i++) {
        const pt = strokes[i];
        const px = cx + pt.dx * radius;
        const py = cy + pt.dy * radius;
        const w1 = r * lobeScale * (1.28 + (i % 3) * 0.1);
        const h1 = r * lobeScale * (0.94 + ((i + 1) % 3) * 0.1);
        const ew = i % 2 === 1 ? h1 : w1;
        const eh = i % 2 === 1 ? w1 : h1;

        ctx.fillStyle = puddleColor;
        ctx.beginPath();
        ctx.ellipse(px, py, ew / 2, eh / 2, 0, 0, Math.PI * 2);
        ctx.fill();

        if (meltFactor > 0.04 && i % 2 === 0) {
            ctx.strokeStyle = pocketRim;
            ctx.lineWidth = Math.max(1.6, radius * 0.015);
            ctx.stroke();
        }

        const signX = (i & 2) === 0 ? 1 : -1;
        const signY = i % 3 === 0 ? 1 : -1;
        ctx.fillStyle = puddleColor;
        ctx.beginPath();
        ctx.ellipse(px + ew * 0.22 * signX, py + eh * 0.16 * signY, (ew * 0.64) / 2, (eh * 0.58) / 2, 0, 0, Math.PI * 2);
        ctx.fill();

        if (meltFactor > 0.04 && i % 3 === 0) {
            ctx.fillStyle = glossColor;
            ctx.beginPath();
            ctx.ellipse(px - ew * 0.16, py - eh * 0.16, (ew * 0.34) / 2, (eh * 0.18) / 2, 0, 0, Math.PI * 2);
            ctx.fill();
        }
    }

    const shredOpacity = Math.min(1, Math.max(0.24, 1 - meltFactor * 0.68));
    const shredColor = lerpColor('#FFF6D6', '#F9D97B', meltFactor, shredOpacity);
    const shredEdge = `rgba(213, 161, 78, ${0.36 * shredOpacity})`;

    ctx.lineCap = 'round';
    for (let i = 0; i < strokes.length; i++) {
        const pt = strokes[i];
        const px = cx + pt.dx * radius;
        const py = cy + pt.dy * radius;
        const baseSeed = i * 23;
        for (let k = 0; k < 5; k++) {
            const [x0, y0, x1, y1] = SHRED_OFFSETS[(baseSeed + k * 13) & 127];
            const p0x = px + x0 * r;
            const p0y = py + y0 * r;
            const p1x = px + x1 * r;
            const p1y = py + y1 * r;

            ctx.strokeStyle = shredEdge;
            ctx.lineWidth = Math.max(3.6, radius * (0.038 + meltFactor * 0.008));
            ctx.beginPath();
            ctx.moveTo(p0x, p0y);
            ctx.lineTo(p1x, p1y);
            ctx.stroke();

            ctx.strokeStyle = shredColor;
            ctx.lineWidth = Math.max(2.5, radius * (0.028 + meltFactor * 0.008));
            ctx.beginPath();
            ctx.moveTo(p0x, p0y);
            ctx.lineTo(p1x, p1y);
            ctx.stroke();
        }
    }

    if (bp > 0.54) {
        const brownAlpha = Math.min(0.78, Math.max(0, (bp - 0.54) / 0.46));
        const charAlpha = Math.min(0.78, Math.max(0, (bp - 0.86) * 4.4));
        for (let i = 0; i < strokes.length; i += 2) {
            const pt = strokes[i];
            const px = cx + pt.dx * radius;
            const py = cy + pt.dy * radius;
            const ox = (((i * 29) % 20) - 10) * 0.016 * radius;
            const oy = (((i * 41) % 20) - 10) * 0.016 * radius;
            const br = radius * (0.024 + (i % 3) * 0.01);
            ctx.fillStyle = `rgba(194, 110, 36, ${brownAlpha * 0.62})`;
            ctx.beginPath();
            ctx.arc(px + ox, py + oy, br, 0, Math.PI * 2);
            ctx.fill();

            ctx.strokeStyle = `rgba(255, 244, 204, ${brownAlpha * 0.42})`;
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.arc(px + ox, py + oy, br * 0.9, 0, Math.PI * 2);
            ctx.stroke();

            if (bp > 0.86 && i % 4 === 0) {
                ctx.fillStyle = `rgba(75, 50, 40, ${charAlpha})`;
                ctx.beginPath();
                ctx.arc(px - ox * 0.6, py + oy * 0.6, radius * 0.024, 0, Math.PI * 2);
                ctx.fill();
            }
        }
    }
}

function drawSliceOverlay(ctx, size, state) {
    const cx = size / 2;
    const cy = size / 2;
    const radius = size * 0.43;

    if (state.showSliceGuides && (state.targetSliceGuideCount || 6) >= 4) {
        const cutsNeeded = Math.floor(state.targetSliceGuideCount / 2);
        ctx.save();
        ctx.strokeStyle = 'rgba(86, 137, 113, 0.62)';
        ctx.lineWidth = 2.2;
        ctx.setLineDash([8, 6]);
        ctx.lineCap = 'round';
        for (let i = 0; i < cutsNeeded; i++) {
            const angle = i * (Math.PI / cutsNeeded);
            const dx = Math.cos(angle) * radius * 1.04;
            const dy = Math.sin(angle) * radius * 1.04;
            ctx.beginPath();
            ctx.moveTo(cx - dx, cy - dy);
            ctx.lineTo(cx + dx, cy + dy);
            ctx.stroke();
        }
        ctx.restore();
    }

    ctx.lineCap = 'round';
    for (const angle of state.sliceAngles || []) {
        const dx = Math.cos(angle) * radius * 1.015;
        const dy = Math.sin(angle) * radius * 1.015;
        const x0 = cx - dx;
        const y0 = cy - dy;
        const x1 = cx + dx;
        const y1 = cy + dy;
        const px = -Math.sin(angle) * 1.5;
        const py = Math.cos(angle) * 1.5;

        ctx.strokeStyle = 'rgba(43, 30, 24, 0.27)';
        ctx.lineWidth = 6.2;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();

        ctx.strokeStyle = '#3A2824';
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(255, 244, 220, 0.72)';
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.moveTo(x0 + px, y0 + py);
        ctx.lineTo(x1 + px, y1 + py);
        ctx.stroke();
    }

    if (state.activeCutStart && state.activeCutEnd) {
        ctx.strokeStyle = 'rgba(243, 204, 139, 0.55)';
        ctx.lineWidth = 8.0;
        ctx.beginPath();
        ctx.moveTo(state.activeCutStart.x, state.activeCutStart.y);
        ctx.lineTo(state.activeCutEnd.x, state.activeCutEnd.y);
        ctx.stroke();

        ctx.strokeStyle = '#E07A5F';
        ctx.lineWidth = 3.4;
        ctx.beginPath();
        ctx.moveTo(state.activeCutStart.x, state.activeCutStart.y);
        ctx.lineTo(state.activeCutEnd.x, state.activeCutEnd.y);
        ctx.stroke();

        ctx.fillStyle = '#FFFDF8';
        ctx.beginPath();
        ctx.arc(state.activeCutEnd.x, state.activeCutEnd.y, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#3A2E34';
        ctx.lineWidth = 2;
        ctx.stroke();
    }
}

function drawBoxLayer(ctx, size, boxId, lidProgress, stampPop, baseOnly) {
    const [lidColor, rimColor, emblemColor, innerColor] = BOX_PALETTES[boxId] || BOX_PALETTES.default;
    const pad = size * 0.05;
    const x = pad;
    const y = pad;
    const w = size - pad * 2;
    const h = size - pad * 2;

    if (baseOnly) {
        ctx.fillStyle = 'rgba(58, 46, 52, 0.22)';
        drawRoundRect(ctx, x, y + 7, w, h, 14);
        ctx.fill();

        ctx.fillStyle = rimColor;
        drawRoundRect(ctx, x, y, w, h, 14);
        ctx.fill();

        const inset = size * 0.055;
        ctx.fillStyle = innerColor;
        drawRoundRect(ctx, x + inset, y + inset, w - inset * 2, h - inset * 2, 9);
        ctx.fill();

        ctx.strokeStyle = 'rgba(58, 46, 52, 0.45)';
        ctx.lineWidth = 1.6;
        ctx.stroke();

        ctx.strokeStyle = '#3A2E34';
        ctx.lineWidth = 2.8;
        drawRoundRect(ctx, x, y, w, h, 14);
        ctx.stroke();
        return;
    }

    const p = Math.min(1, Math.max(0, lidProgress));
    const flapInset = size * 0.06;
    const flapW = size * 0.085 * Math.sin(p * Math.PI);
    if (flapW > 1.5) {
        ctx.fillStyle = rimColor;
        ctx.strokeStyle = '#3A2E34';
        ctx.lineWidth = 2.6;
        ctx.fillRect(x, y + flapInset, flapW, h - flapInset * 2);
        ctx.strokeRect(x, y + flapInset, flapW, h - flapInset * 2);
        ctx.fillRect(x + w - flapW, y + flapInset, flapW, h - flapInset * 2);
        ctx.strokeRect(x + w - flapW, y + flapInset, flapW, h - flapInset * 2);
    }

    const lidH = h * p;
    ctx.fillStyle = 'rgba(58, 46, 52, 0.17)';
    drawRoundRect(ctx, x, y + 4, w, lidH, 14);
    ctx.fill();

    ctx.fillStyle = lidColor;
    drawRoundRect(ctx, x, y, w, lidH, 14);
    ctx.fill();

    if (p > 0.35) {
        ctx.fillStyle = `rgba(255, 255, 255, ${0.3 * p})`;
        drawRoundRect(ctx, x + 10, y + 8, w - 20, Math.max(6, lidH * 0.14), 8);
        ctx.fill();
    }

    ctx.strokeStyle = '#3A2E34';
    ctx.lineWidth = 2.8;
    drawRoundRect(ctx, x, y, w, lidH, 14);
    ctx.stroke();

    if (stampPop > 0.02 && p > 0.72) {
        const scx = x + w * 0.5;
        const scy = y + lidH * 0.5;
        const sr = size * 0.16 * stampPop;
        ctx.fillStyle = '#FFFDF8';
        ctx.beginPath();
        ctx.arc(scx, scy, sr, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#3A2E34';
        ctx.lineWidth = 2.6;
        ctx.stroke();

        ctx.fillStyle = emblemColor;
        ctx.beginPath();
        ctx.arc(scx, scy, sr * 0.66, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#FFFDF8';
        ctx.beginPath();
        ctx.arc(scx, scy, sr * 0.24, 0, Math.PI * 2);
        ctx.fill();
    }
}

export function drawOvenHeatGauge(canvas, progress, preference, burnGuardEnabled, sweetSpotBonus = 0) {
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const bonus = Math.min(0.12, Math.max(0, sweetSpotBonus));
    const goldenLow = Math.min(0.62, Math.max(0.54, 0.62 - bonus * 0.45));
    const goldenHigh = Math.min(0.91, Math.max(0.85, 0.85 + bonus * 0.45));
    const wellDoneHigh = Math.min(0.99, Math.max(0.96, 0.96 + bonus * 0.25));

    const innerW = w - 8;
    const top = 6;
    const innerH = h - 12;

    ctx.save();
    drawRoundRect(ctx, 4, top, innerW, innerH, 10);
    ctx.clip();

    const band = (start, end, color) => {
        ctx.fillStyle = color;
        ctx.fillRect(4 + innerW * start, top, innerW * (end - start), innerH);
    };

    band(0, goldenLow, 'rgba(243, 204, 139, 0.55)');
    band(goldenLow, goldenHigh, preference === 'regular' ? '#81B29A' : '#F3CC8B');
    band(goldenHigh, wellDoneHigh, preference === 'wellDone' ? '#81B29A' : '#E07A5F');
    band(wellDoneHigh, 1.0, '#4B3228');
    ctx.restore();

    ctx.strokeStyle = '#3A2E34';
    ctx.lineWidth = 2.2;
    drawRoundRect(ctx, 2, 4, w - 4, h - 8, 11);
    ctx.stroke();

    if (burnGuardEnabled) {
        const guardPos = preference === 'wellDone' ? 0.93 : 0.82;
        const gx = 4 + innerW * guardPos;
        ctx.strokeStyle = '#568971';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(gx, 2);
        ctx.lineTo(gx, h - 2);
        ctx.stroke();
    }

    const mx = 4 + innerW * Math.min(1, Math.max(0, progress));
    ctx.fillStyle = '#FFFFFF';
    drawRoundRect(ctx, mx - 5, 2, 10, h - 4, 5);
    ctx.fill();
    ctx.strokeStyle = '#3A2E34';
    ctx.lineWidth = 2.2;
    ctx.stroke();
}