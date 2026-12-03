import { drawEntranceGuest, drawEntranceWall } from './shopEntrance.js';
import { AUDIO_PATHS, CozyAudio } from './audio';
import { Sprites } from './assets';
import { getStageScale } from './fullscreen.js';

import speechTimings from './speechTimings.json';
import cutsceneEyes from './cutsceneEyes.json';

const CUTSCENE_EYES_PATH = 'assets/images/characters/cutscene_eyes.webp';

const TABLE_LAYOUTS = {
    banquette: { seat: { x: 102, y: 483 }, tabletop: { x: 178, y: 457 }, spacing: 572, booth: true },
    table_royal_booth: { seat: { x: 102, y: 483 }, tabletop: { x: 178, y: 457 }, spacing: 572, booth: true },
    table_cat_cafe: { seat: { x: 71, y: 471 }, tabletop: { x: 184, y: 403 }, spacing: 576, booth: false },
    table_lavender_cafe: { seat: { x: 71, y: 471 }, tabletop: { x: 184, y: 403 }, spacing: 576, booth: false },
    table_garden: { seat: { x: 85, y: 464 }, tabletop: { x: 184, y: 400 }, spacing: 576, booth: false },
    table_coastal_wicker: { seat: { x: 85, y: 464 }, tabletop: { x: 184, y: 400 }, spacing: 576, booth: false },
    table_gingham: { seat: { x: 85, y: 466 }, tabletop: { x: 184, y: 403 }, spacing: 576, booth: false },
    table_checker_cloth: { seat: { x: 85, y: 466 }, tabletop: { x: 184, y: 403 }, spacing: 576, booth: false },
    default: { seat: { x: 71, y: 454 }, tabletop: { x: 184, y: 392 }, spacing: 576, booth: false },
};

const EAT_HOLDS_MS = [820, 165, 310, 340];
const EAT_CYCLE_MS = EAT_HOLDS_MS.reduce((a, b) => a + b, 0);
const RENDER_SLOTS = [
    'wallpaper', 'flooring', 'counter', 'tables', 'wallArt',
    'ceilingLights', 'windowLights', 'floorSign', 'counterLeft',
    'counterRight', 'pizzaBox', 'pet', 'mascot',
];
const EXTERIOR_SLOTS = ['awning', 'planter', 'streetSign'];
const OPTIONAL_SLOTS = new Set(['ceilingLights', 'windowLights', 'floorSign', 'pet', 'mascot']);
const IDLE_COUNTER_LEFT = new Set(['top_lucky_cat', 'top_plant', 'top_flower_vase', 'top_bonsai', 'top_candle_lantern']);
const ANIM_COUNTER_RIGHT = new Set(['top_espresso', 'top_jukebox', 'top_tea_set', 'top_gramophone']);
const WALKER_PATHS = Array.from({ length: 4 }, (_, w) =>
    Array.from({ length: 4 }, (_, f) => `assets/images/restaurant/walker_${w}_f${f}.webp`)
);

export class RestaurantStageRenderer {
    constructor(canvas, catalogs, interactive = true) {
        this.canvas = canvas;
        this.ctx = canvas.getContext('2d', { alpha: false });
        this.catalogs = catalogs;
        this.interactive = interactive;
        this.decorById = new Map((catalogs.decorItems || []).map((d) => [d.id, d]));
        this.defaultDecorBySlot = new Map();
        for (const d of catalogs.decorItems || []) {
            if (!this.defaultDecorBySlot.has(d.slot)) {
                this.defaultDecorBySlot.set(d.slot, d);
            }
        }
        this.exteriorById = new Map((catalogs.exteriorSkins || []).map((e) => [e.id, e]));
        this.defaultExteriorBySlot = new Map();
        for (const e of catalogs.exteriorSkins || []) {
            if (!this.defaultExteriorBySlot.has(e.slot)) {
                this.defaultExteriorBySlot.set(e.slot, e);
            }
        }

        this.equippedDecor = {};
        this.resolvedDecor = {};
        this.equippedExteriorSkins = {};
        this.resolvedExterior = {};
        this.rushQueue = [];
        this.diningCapacity = 4;
        this.tipJarTier = 0;
        this.customer = null;
        this.owner = null;
        this.seatedDiners = [];
        this.slotCache = new Map();

        this.cssW = 800;
        this.cssH = 450;
        this.dpr = 1;
        this.sunbeamGrad = null;

        this.walkers = [
            { walkerIndex: Math.floor(Math.random() * 4), goingRight: true, x: 310, speed: 52, distance: 0, cooldown: 0, active: true },
            { walkerIndex: Math.floor(Math.random() * 4), goingRight: false, x: 1165, speed: 62, distance: 0, cooldown: 5.5, active: false },
        ];

        this.tapBursts = [];
        this.hitBoxes = [];
        this.rafId = null;
        this.lastTime = 0;
        this.running = false;

        if (this.ctx) {
            const grad = this.ctx.createLinearGradient(0, 0, 0, 720);
            grad.addColorStop(0, 'rgba(255, 246, 214, 0.11)');
            grad.addColorStop(0.5, 'rgba(255, 246, 214, 0.04)');
            grad.addColorStop(1, 'rgba(255, 246, 214, 0)');
            this.sunbeamGrad = grad;
        }

        // Pre-bake reusable lantern glow sprite to avoid creating 6 radial gradients per frame at dusk.
        const haloCanvas = document.createElement('canvas');
        haloCanvas.width = 76;
        haloCanvas.height = 76;
        const hctx = haloCanvas.getContext('2d');
        if (hctx) {
            const halo = hctx.createRadialGradient(38, 38, 1, 38, 38, 38);
            halo.addColorStop(0, 'rgba(255,218,147,0.65)');
            halo.addColorStop(1, 'rgba(255,218,147,0)');
            hctx.fillStyle = halo;
            hctx.fillRect(0, 0, 76, 76);
            hctx.fillStyle = 'rgba(255,226,167,1)';
            hctx.beginPath();
            hctx.ellipse(38, 38, 5, 7, 0, 0, Math.PI * 2);
            hctx.fill();
        }
        this.lanternHaloCanvas = haloCanvas;

        this._syncCanvasMetrics();
        if (typeof ResizeObserver !== 'undefined' && this.canvas) {
            this._resizeObserver = new ResizeObserver(() => this._syncCanvasMetrics());
            this._resizeObserver.observe(this.canvas);
        }
        this._onStageResize = () => this._syncCanvasMetrics();
        window.addEventListener('cozy:stage-resize', this._onStageResize);

        if (interactive && this.canvas) {
            this.onPointerDown = this.handlePointerDown.bind(this);
            this.canvas.addEventListener('pointerdown', this.onPointerDown);
        }
    }

    _syncCanvasMetrics() {
        if (!this.canvas) return;
        const w = this.canvas.clientWidth;
        const h = this.canvas.clientHeight;
        if (!w || !h) return;
        this.cssW = w;
        this.cssH = h;
        const stageScale = getStageScale();
        this.dpr = Math.min(2.5, Math.max(1, (window.devicePixelRatio || 1) * stageScale), Math.sqrt(3686400 / (w * h)));
        const targetW = Math.round(w * this.dpr);
        const targetH = Math.round(h * this.dpr);
        if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
            this.canvas.width = targetW;
            this.canvas.height = targetH;
        }
    }

    setSceneState({ equippedDecor, equippedExteriorSkins = null, decorPositions = {}, diningCapacity = 4, tipJarTier = 0, customer = null, owner = null, seatedDiners = [], rushQueue = [] }) {
        const prevCustomerId = this.customer?.id || null;
        this.equippedDecor = equippedDecor || {};
        if (equippedExteriorSkins !== null) {
            this.equippedExteriorSkins = equippedExteriorSkins || {};
        }
        this.decorPositions = decorPositions || {};
        this.diningCapacity = Math.max(4, Number(diningCapacity || 4));
        this.tipJarTier = tipJarTier;
        this.customer = customer;
        this.owner = owner;
        this.seatedDiners = seatedDiners || [];
        this.rushQueue = Array.isArray(rushQueue) ? rushQueue.slice(0, 3) : [];

        const resolved = {};
        for (const slot of RENDER_SLOTS) {
            resolved[slot] = this.decorForSlot(slot, OPTIONAL_SLOTS.has(slot));
        }
        this.resolvedDecor = resolved;

        const resolvedExt = {};
        for (const slot of EXTERIOR_SLOTS) {
            const id = this.equippedExteriorSkins?.[slot];
            resolvedExt[slot] = (id && this.exteriorById.has(id))
                ? this.exteriorById.get(id)
                : (this.defaultExteriorBySlot.get(slot) || null);
        }
        this.resolvedExterior = resolvedExt;

        if (!this.customer || (prevCustomerId && prevCustomerId !== this.customer.id)) {
            this.slotCache.delete('customer');
        }
        if (!this.owner) {
            this.slotCache.delete('owner');
        }

        this._warmCurrentSceneSprites();
    }

    _resolveTalkKey(id, pose) {
        const direct = `${id}_${pose}_talk`;
        if (speechTimings[direct]) return direct;
        const fallback = id === 'owner' ? 'owner_idle_talk' : `${id}_neutral_talk`;
        if (speechTimings[fallback]) return fallback;
        return null;
    }

    _warmCurrentSceneSprites() {
        const toLoad = [];
        const queue = (path) => {
            if (path && !Sprites.isReady(path)) {
                toLoad.push(path);
            }
        };

        queue('assets/images/restaurant/outside_street_bg.webp');
        for (const frames of WALKER_PATHS) {
            for (const path of frames) {
                queue(path);
            }
        }

        for (const slot of RENDER_SLOTS) {
            const item = this.resolvedDecor[slot];
            if (!item) {
                this.slotCache.delete(slot);
                if (slot === 'tables') this.slotCache.delete('tables_front');
                continue;
            }
            queue(item.sceneAsset);
            if (item.framePrefix && item.frameCount > 1) {
                for (let f = 0; f < item.frameCount; f++) {
                    queue(`${item.framePrefix}${f}.webp`);
                }
            }
            if (slot === 'tables') {
                queue(`assets/images/restaurant/${item.id}_front.webp`);
            }
        }

        for (const slot of EXTERIOR_SLOTS) {
            const ext = this.resolvedExterior[slot];
            if (ext?.sceneAsset) queue(ext.sceneAsset);
        }

        for (const qId of this.rushQueue) {
            if (qId) queue(`assets/images/characters/${qId}_neutral.webp`);
        }

        if (this.tipJarTier > 0) {
            queue(`assets/images/restaurant/bank_tier_${this.tipJarTier}.webp`);
        }

        if (this.customer?.id) {
            if (this.owner) queue(CUTSCENE_EYES_PATH);
            const pose = this.customer.id.startsWith('guest_') ? 'neutral' : this.customer.expression || 'neutral';
            queue(`assets/images/characters/${this.customer.id}_${pose}.webp`);
            queue(`assets/images/characters/${this.customer.id}_neutral.webp`);
            const talkKey = this._resolveTalkKey(this.customer.id, pose);
            if (talkKey) {
                queue(`assets/images/characters/speech/${talkKey}.webp`);
            }
        }

        if (this.owner) {
            const pose = this.owner.expression === 'happy' ? 'happy' : 'idle';
            queue(`assets/images/characters/main_chef_half_${pose}_f0.webp`);
            queue('assets/images/characters/main_chef_half_idle_f0.webp');
            const talkKey = this._resolveTalkKey('owner', pose);
            if (talkKey) {
                queue(`assets/images/characters/speech/${talkKey}.webp`);
            }
        }

        for (const g of this.seatedDiners) {
            for (let f = 0; f < EAT_HOLDS_MS.length; f++) {
                queue(`assets/images/characters/${g.characterId}_eat_f${f}.webp`);
            }
            if (g.pizzaBoxAsset) queue(g.pizzaBoxAsset);
        }

        if (toLoad.length > 0) {
            Sprites.preloadBatch(toLoad, null, 8).catch(() => {});
        }
    }

    decorForSlot(slot, optional = false) {
        const id = this.equippedDecor?.[slot];
        if (id && this.decorById.has(id)) return this.decorById.get(id);
        if (optional) return null;
        return this.defaultDecorBySlot.get(slot) || null;
    }

    start() {
        if (this.running) return;
        this._syncCanvasMetrics();
        this.running = true;
        this.lastTime = performance.now();
        const loop = (now) => {
            if (!this.running) return;
            const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
            this.lastTime = now;
            if (!document.hidden && this.cssW > 0 && this.cssH > 0) {
                this.update(dt, now);
                this.render(now);
            }
            this.rafId = requestAnimationFrame(loop);
        };
        this.rafId = requestAnimationFrame(loop);
    }

    stop() {
        this.running = false;
        if (this.rafId) {
            cancelAnimationFrame(this.rafId);
            this.rafId = null;
        }
    }

    destroy() {
        this.stop();
        this._resizeObserver?.disconnect();
        this._resizeObserver = null;
        if (this._onStageResize) {
            window.removeEventListener('cozy:stage-resize', this._onStageResize);
            this._onStageResize = null;
        }
        if (this.onPointerDown && this.canvas) {
            this.canvas.removeEventListener('pointerdown', this.onPointerDown);
        }
        this.slotCache.clear();
    }

    update(dt, now) {
        for (let i = 0; i < this.walkers.length; i++) {
            const w = this.walkers[i];
            if (!w.active) {
                w.cooldown -= dt;
                if (w.cooldown <= 0) {
                    const other = this.walkers[1 - i];
                    let nextIdx = Math.floor(Math.random() * 4);
                    if (other.active && nextIdx === other.walkerIndex) {
                        nextIdx = (nextIdx + 1) % 4;
                    }
                    w.walkerIndex = nextIdx;
                    w.goingRight = Math.random() < 0.5;
                    w.x = w.goingRight ? 240 : 1165;
                    w.speed = (i === 0 ? 48 : 58) + Math.random() * 14;
                    w.distance = 0;
                    w.active = true;
                }
            } else {
                const step = w.speed * dt;
                w.distance += step;
                w.x += w.goingRight ? step : -step;
                if ((w.goingRight && w.x > 1165) || (!w.goingRight && w.x < 240)) {
                    w.active = false;
                    w.cooldown = 4.6 + Math.random() * 6.4;
                }
            }
        }

        for (let i = this.tapBursts.length - 1; i >= 0; i--) {
            if (now - this.tapBursts[i].bornAt > 680) {
                this.tapBursts.splice(i, 1);
            }
        }
    }

    handlePointerDown(e) {
        const rect = this.canvas.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const px = (e.clientX - rect.left) * (this.cssW / rect.width);
        const py = (e.clientY - rect.top) * (this.cssH / rect.height);

        for (let i = this.hitBoxes.length - 1; i >= 0; i--) {
            const box = this.hitBoxes[i];
            if (px >= box.x && px <= box.x + box.w && py >= box.y && py <= box.y + box.h) {
                CozyAudio.playSfx(box.sfx);
                CozyAudio.haptic(false);
                this.tapBursts.push({
                    stageX: box.stageCenterX,
                    stageY: box.stageTopY,
                    iconPath: box.iconPath,
                    bornAt: performance.now(),
                    target: box.id,
                });
                return;
            }
        }
    }

    _drawExpandedShell(ctx, width, wing, backScale, wall, floor) {
        // Reuse the equipped material so the floor, baseboard and side walls meet at the same horizon.
        const shell = this.expandedShell;
        if (shell?.width === width && shell.wall === wall && shell.floor === floor) {
            ctx.drawImage(shell.canvas, 0, 0, width, 720);
            return;
        }
        const canvas = document.createElement('canvas');
        canvas.width = Math.ceil(width);
        canvas.height = 720;
        const surface = canvas.getContext('2d');
        surface.fillStyle = '#e6cfab';
        surface.fillRect(0, 0, width, 720);
        surface.drawImage(floor, 0, 487, 1920, 233, (width - 1920) / 2, 329, 1920, 391);
        const backTop = 330 - 486 * backScale;
        for (let x = 0; x < wing; x++) {
            const z = 1 - x / wing;
            const top = backTop - 105 * z;
            const height = 331 + 174 * z - top;
            const strip = 2 + 290 * (1 - z);
            surface.drawImage(wall, strip, 0, 3, 487, x, top, 1.15, height);
            surface.drawImage(wall, 1916 - strip, 0, 3, 487, width - x - 1, top, 1.15, height);
        }
        this.expandedShell = { width, wall, floor, canvas };
        ctx.drawImage(canvas, 0, 0, width, 720);
    }

    render(now) {
        const ctx = this.ctx;
        if (!ctx) return;

        const cssW = this.cssW;
        const cssH = this.cssH;
        const dpr = this.dpr;

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.imageSmoothingEnabled = true;
        ctx.fillStyle = '#FAF4EA';
        ctx.fillRect(0, 0, cssW, cssH);

        const coreW = 1280;
        const wideW = 1920;
        const stageH = 720;
        const screenAspect = cssW / Math.max(1, cssH);
        const stageW = Math.min(wideW, stageH * screenAspect);
        const coreLeft = (stageW - coreW) / 2;
        const wideLeft = (stageW - wideW) / 2;

        const scale = Math.max(cssW / stageW, cssH / stageH);
        const drawW = stageW * scale;
        const drawH = stageH * scale;
        const offsetX = (cssW - drawW) / 2;
        const offsetY = (cssH - drawH) / 2;

        ctx.save();
        ctx.translate(offsetX, offsetY);
        ctx.scale(scale, scale);

        this.hitBoxes.length = 0;
        const recordHit = (id, sx, sy, sw, sh, sfx, iconPath) => {
            if (!this.interactive) return;
            const matrix = ctx.getTransform();
            this.hitBoxes.push({
                id,
                x: (matrix.e + sx * matrix.a) / dpr,
                y: (matrix.f + sy * matrix.d) / dpr,
                w: sw * matrix.a / dpr,
                h: sh * matrix.d / dpr,
                stageCenterX: ((matrix.e + (sx + sw * .5) * matrix.a) / dpr - offsetX) / scale,
                stageTopY: ((matrix.f + (sy + 8) * matrix.d) / dpr - offsetY) / scale,
                sfx,
                iconPath,
            });
        };

        const blitImg = (img, x, y, w, h, flipX = false) => {
            if (!img) return;
            if (flipX) {
                ctx.save();
                ctx.translate(x + w, y);
                ctx.scale(-1, 1);
                ctx.drawImage(img, 0, 0, w, h);
                ctx.restore();
            } else {
                ctx.drawImage(img, x, y, w, h);
            }
        };

        const drawSlotImg = (slotKey, path, x, y, w, h, flipX = false, fallbackPath = null) => {
            let img = Sprites.get(path);
            if (!img && slotKey) {
                img = this.slotCache.get(slotKey) || null;
            }
            if (!img && fallbackPath) {
                img = Sprites.get(fallbackPath);
            }
            if (img && slotKey) {
                this.slotCache.set(slotKey, img);
            }
            blitImg(img, x, y, w, h, flipX);
        };

        const itemFallback = (item) => {
            if (!item) return null;
            if (item.sceneAsset) return item.sceneAsset;
            if (item.framePrefix) return `${item.framePrefix}0.webp`;
            return null;
        };

        const tapFrameUrl = (item, target) => {
            if (this.tapBursts.length === 0 || !item.framePrefix) return itemFallback(item);
            const burst = this.tapBursts.findLast((entry) => entry.target === target);
            const frame = burst ? 1 + Math.floor((now - burst.bornAt) / 110) : 0;
            return frame > 0 && frame < item.frameCount
                ? `${item.framePrefix}${frame}.webp`
                : itemFallback(item);
        };

        const frameUrl = (item, durationMs, offsetMs = 0) => {
            if (!item) return null;
            if (item.framePrefix && item.frameCount > 1) {
                const idx = Math.floor((now + offsetMs) / durationMs) % item.frameCount;
                return `${item.framePrefix}${idx}.webp`;
            }
            return item.sceneAsset;
        };

        const expanded = true;
        const wing = stageW * .10;
        const backScale = Math.max((stageW - 2 * wing) / wideW, Math.min(.72, stageW / 1480));
        if (expanded) {
            const floorImage = Sprites.get(this.resolvedDecor.flooring?.sceneAsset) || this.slotCache.get('flooring') || null;
            const wallImage = Sprites.get(this.resolvedDecor.wallpaper?.sceneAsset) || this.slotCache.get('wallpaper') || null;
            if (floorImage) this.slotCache.set('flooring', floorImage);
            if (wallImage) this.slotCache.set('wallpaper', wallImage);
            if (floorImage && wallImage) this._drawExpandedShell(ctx, stageW, wing, backScale, wallImage, floorImage);
            ctx.save();
            ctx.beginPath();
            ctx.rect(wing, 0, stageW - 2 * wing, 331);
            ctx.clip();
            ctx.translate(stageW / 2, 330);
            ctx.scale(backScale, backScale);
            ctx.translate(-stageW / 2, -486);
        }
        drawSlotImg('outside_street', 'assets/images/restaurant/outside_street_bg.webp', wideLeft, 0, wideW, stageH);

        // Mount two sconces to the bakery facade in the part visible through the shop window.
        for (const x of [951, 1190]) {
            const cx = wideLeft + x;
            ctx.fillStyle = '#65564d';
            ctx.fillRect(cx - 2, 247, 4, 19);
            ctx.beginPath();
            ctx.moveTo(cx - 8, 250);
            ctx.lineTo(cx, 244);
            ctx.lineTo(cx + 8, 250);
            ctx.closePath();
            ctx.fill();
            ctx.fillRect(cx - 6, 250, 12, 12);
            ctx.fillStyle = '#d7caae';
            ctx.fillRect(cx - 4, 251, 8, 9);
        }
        const dusk = Math.max(0, Math.min(1, ((this.daylightProgress || 0) - 0.60) / 0.32));
        if (dusk) {
            ctx.fillStyle = `rgba(38, 44, 84, ${dusk * 0.78})`;
            ctx.fillRect(wideLeft, 0, wideW, stageH);
            // Lanterns share coordinates with the exterior artwork, behind the window frame.
            if (this.lanternHaloCanvas) {
                ctx.save();
                ctx.globalAlpha = dusk;
                for (const [x, y] of [[194,226], [444,226], [1506,226], [1694,226], [951,255], [1190,255]]) {
                    const cx = wideLeft + x;
                    ctx.drawImage(this.lanternHaloCanvas, cx - 38, y - 38);
                }
                ctx.restore();
            }
        }
        for (let laneIdx = 0; laneIdx < this.walkers.length; laneIdx++) {
            const w = this.walkers[laneIdx];
            if (!w.active) continue;
            const wi = w.walkerIndex % 4;
            const frame = Math.floor(w.distance / 28) % 4;
            const bobY = frame === 1 || frame === 3 ? -2.4 : 0;
            const drawH = laneIdx === 0 ? 156 : 172;
            const drawW = drawH * (160 / 224);
            const baseTop = laneIdx === 0 ? 228 : 238;
            drawSlotImg(
                `walker_${laneIdx}_${wi}`,
                WALKER_PATHS[wi][frame],
                coreLeft + w.x - drawW * 0.5,
                baseTop + bobY,
                drawW,
                drawH,
                !w.goingRight,
                WALKER_PATHS[wi][0]
            );
        }

        for (let qIdx = 0; qIdx < this.rushQueue.length; qIdx++) {
            const qId = this.rushQueue[qIdx];
            if (!qId) continue;
            const bob = Math.sin(now * 0.005 + qIdx * 1.6) * 2.5;
            const qx = coreLeft + 448 + qIdx * 96;
            const qy = 204 + bob;
            drawSlotImg(
                `rush_queue_${qIdx}`,
                `assets/images/characters/${qId}_neutral.webp`,
                qx,
                qy,
                104,
                114
            );
        }

        const extSign = this.resolvedExterior.streetSign;
        if (extSign?.sceneAsset) {
            const sway = Math.sin(now * 0.0022) * 1.8;
            drawSlotImg('ext_streetSign', extSign.sceneAsset, coreLeft + 748 + sway, 174, 86, 86);
        }

        const extPlanter = this.resolvedExterior.planter;
        if (extPlanter?.sceneAsset) {
            drawSlotImg('ext_planter', extPlanter.sceneAsset, coreLeft + 376, 258, 462, 68);
        }

        const extAwning = this.resolvedExterior.awning;
        if (extAwning?.sceneAsset) {
            drawSlotImg('ext_awning', extAwning.sceneAsset, coreLeft + 370, 118, 474, 72);
        }

        const rd = this.resolvedDecor;
        const wall = rd.wallpaper;
        const floor = rd.flooring;
        const counter = rd.counter;
        const tables = rd.tables;
        const wallArt = rd.wallArt;
        const ceilingLights = rd.ceilingLights;
        const windowLights = rd.windowLights;
        const floorSign = rd.floorSign;
        const counterLeft = rd.counterLeft;
        const counterRight = rd.counterRight;
        const pizzaBox = rd.pizzaBox;
        const pet = rd.pet;
        const mascot = rd.mascot;

        if (floor && !expanded) drawSlotImg('flooring', floor.sceneAsset, wideLeft, 0, wideW, stageH);
        if (this.arrival) {
            ctx.save();
            ctx.translate(wideLeft, 0);
            const wallImg = Sprites.get(wall?.sceneAsset) || this.slotCache.get('wallpaper') || null;
            if (wallImg) this.slotCache.set('wallpaper', wallImg);
            drawEntranceWall(ctx, wallImg, this.arrival);
            ctx.restore();
        } else if (wall) {
            drawSlotImg('wallpaper', wall.sceneAsset, wideLeft, 0, wideW, stageH);
        }

        if (this.sunbeamGrad && dusk < 1) {
            ctx.save();
            ctx.globalAlpha = 1 - dusk;
            ctx.fillStyle = this.sunbeamGrad;
            ctx.beginPath();
            ctx.moveTo(coreLeft + coreW * 0.30, stageH * 0.19);
            ctx.lineTo(coreLeft + coreW * 0.65, stageH * 0.19);
            ctx.lineTo(coreLeft + coreW * 0.73, stageH * 0.78);
            ctx.lineTo(coreLeft + coreW * 0.23, stageH * 0.78);
            ctx.closePath();
            ctx.fill();
            ctx.restore();
        }

        if (windowLights) {
            drawSlotImg('windowLights', frameUrl(windowLights, 420), coreLeft + 374, 124, 466, 110, false, itemFallback(windowLights));
        } else {
            this.slotCache.delete('windowLights');
        }

        if (wallArt) {
            const artUrl = wallArt.id === 'art_neon_cat' ? frameUrl(wallArt, 460) : tapFrameUrl(wallArt, 'wallArt');
            const w = Math.min(224, stageW * .18);
            const anchors = [Math.max(2, coreLeft+66), 6, stageW-w-12];
            const x = anchors[this.decorPositions?.wallArt || 0];
            drawSlotImg('wallArt', artUrl, x, 118, w, w*172/224, false, itemFallback(wallArt));
            recordHit('wallArt', x, 118, w, w*172/224, AUDIO_PATHS.sfxButtonTap, 'assets/images/ui/icon_star.webp');
        }

        if (ceilingLights) {
            const fb = itemFallback(ceilingLights);
            drawSlotImg('ceilingLights_0', frameUrl(ceilingLights, 480, 0), coreLeft + 114, 0, 126, 126, false, fb);
            drawSlotImg('ceilingLights_1', frameUrl(ceilingLights, 520, 140), coreLeft + 544, 0, 126, 126, false, fb);
            drawSlotImg('ceilingLights_2', frameUrl(ceilingLights, 560, 280), coreLeft + 970, 0, 126, 126, false, fb);
        } else {
            this.slotCache.delete('ceilingLights_0');
            this.slotCache.delete('ceilingLights_1');
            this.slotCache.delete('ceilingLights_2');
        }

        const drawShadow = (cx, y, w) => {
            ctx.fillStyle = 'rgba(58, 46, 52, 0.24)';
            ctx.beginPath();
            ctx.ellipse(cx, y, w * 0.36, 7, 0, 0, Math.PI * 2);
            ctx.fill();
        };

        if (pet && pet.framePrefix) {
            drawShadow(coreLeft + 694 + 62, 248 + 118, 124);
            drawSlotImg('pet', frameUrl(pet, 460), coreLeft + 694, 248, 124, 124, false, `${pet.framePrefix}0.webp`);
            recordHit('pet', coreLeft + 694, 248, 124, 124, AUDIO_PATHS.sfxPetPurr, 'assets/images/ui/icon_heart.webp');
        } else {
            this.slotCache.delete('pet');
        }

        const signPosition = this.decorPositions?.floorSign || 0;
        const signWidth = Math.min(90, stageW * .072);
        if (expanded) ctx.restore();
        if (this.arrival) drawEntranceGuest(ctx, this.arrival, dpr);

        // Mascot positioned neatly in the upper-right interior corner beside the doorway.
        if (mascot && mascot.framePrefix) {
            const mascotW = Math.min(156, stageW * 0.122);
            const mascotH = mascotW * (342 / 268);
            const mx = stageW * 0.875 - mascotW * 0.5;
            const my = 408 - mascotH;
            drawShadow(mx + mascotW * 0.44, 404, mascotW * 0.82);
            drawSlotImg('mascot', tapFrameUrl(mascot, 'mascot'), mx, my, mascotW, mascotH, false, `${mascot.framePrefix}0.webp`);
            recordHit('mascot', mx, my, mascotW, mascotH, AUDIO_PATHS.sfxCoinChime, 'assets/images/ui/icon_star.webp');
        } else {
            this.slotCache.delete('mascot');
        }

        if (tables) {
            const layout = TABLE_LAYOUTS[tables.id] || TABLE_LAYOUTS.default;
            const back = Sprites.get(tables.sceneAsset);
            const front = Sprites.get(`assets/images/restaurant/${tables.id}_front.webp`);
            // Front pair anchored symmetrically in left/right foreground corners; rear pair centered symmetrically in the middle.
            for (let seat = 0; seat < this.diningCapacity; seat++) {
                const side = seat % 2;
                const mirrored = side === 1;
                const cropX = side * layout.spacing;
                const center = layout.tabletop.x + cropX;
                const rear = seat < 2;
                const scale = Math.min(rear ? 0.57 : 0.85, stageW / (rear ? 1850 : 1250));
                const destination = stageW * (rear ? [0.38, 0.62][side] : [0.21, 0.79][side]);
                const guest = this.seatedDiners.find(d => d.seatIndex === seat);
                ctx.save();
                ctx.translate(destination, rear ? 404 : 547);
                ctx.scale(scale, scale);
                ctx.translate(-center, -580);
                if (back) ctx.drawImage(back, cropX, 0, 370, 720, cropX, 0, 370, 720);
                if (guest) {
                    const size = guest.characterId === 'leo_kid' ? 218 : 270;
                    const seatX = center + (layout.seat.x-layout.tabletop.x) * (mirrored ? -1 : 1);
                    const top = layout.seat.y - 202 * size / 280;
                    const left = seatX - (mirrored ? 170 : 110) * size / 280;
                    const elapsed = ((now-guest.startedAt+seat*170) % EAT_CYCLE_MS + EAT_CYCLE_MS) % EAT_CYCLE_MS;
                    let frame = 0, end = EAT_HOLDS_MS[0];
                    while (elapsed >= end && frame < 3) end += EAT_HOLDS_MS[++frame];
                    const path = `assets/images/characters/${guest.characterId}_eat_f`;
                    ctx.save();
                    ctx.beginPath();
                    ctx.rect(left, top-2, size, layout.booth ? layout.seat.y + 17 - top : size+4);
                    ctx.clip();
                    drawSlotImg(`diner_${seat}_${guest.characterId}`, path+frame+'.webp',
                        left, top, size, size, mirrored, path+'0.webp');
                    ctx.restore();
                    if (front) ctx.drawImage(front, cropX, 0, 370, 720, cropX, 0, 370, 720);
                    const box = guest.pizzaBoxAsset || rd.pizzaBox?.sceneAsset || 'assets/images/restaurant/box_kraft.webp';
                    drawSlotImg('diner_box_'+seat, box, center-28, layout.tabletop.y-38.6, 56, 56);
                }
                for (const [slot, item] of [['counterLeft', counterLeft], ['counterRight', counterRight]]) {
                    const place = this.decorPositions?.[slot] || 0;
                    if (!item || place === 0 || seat !== (place === 1 ? 0 : this.diningCapacity-1)) continue;
                    const x = center + (slot === 'counterLeft' ? -72 : 29);
                    drawSlotImg(slot, frameUrl(item,600), x, layout.tabletop.y-41, 43, 43);
                }
                ctx.restore();
            }
        }

        if (floorSign) {
            // Ground floor sign neatly on the wooden floor (default: lower-left corner clear of tables and upper-right mascot).
            const signAnchors = [
                [stageW * 0.082, 478],
                [stageW * 0.50, 414],
                [stageW * 0.918, 478],
            ];
            const [anchorX, signBase] = signAnchors[signPosition] || signAnchors[0];
            const signX = Math.max(8, Math.min(stageW - signWidth - 8, anchorX - signWidth * 0.5));
            const signHeight = signWidth * 144 / 132;
            drawShadow(signX + signWidth / 2, signBase - 4, signWidth * 0.9);
            drawSlotImg('floorSign', floorSign.sceneAsset, signX, signBase - signHeight, signWidth, signHeight, false, itemFallback(floorSign));
        } else {
            this.slotCache.delete('floorSign');
        }

        const counterH = 186;
        const counterCharBottom = stageH - (counterH - 22);
        const counterPropBottom = stageH - (counterH - 22);

        const isTwoCharConversation = Boolean(this.customer && this.owner);
        const eyeSheet = isTwoCharConversation ? Sprites.get(CUTSCENE_EYES_PATH) : null;

        const drawTalkingCharacter = (id, slotKey, x, y, size, exp, talking, bounceAt, flipX = false) => {
            const pose = id === 'owner' ? (exp === 'happy' ? 'happy' : 'idle') : (exp || 'neutral');
            const basePath = id === 'owner'
                ? `assets/images/characters/main_chef_half_${pose}_f0.webp`
                : `assets/images/characters/${id}_${pose}.webp`;
            const fallbackPath = id === 'owner'
                ? 'assets/images/characters/main_chef_half_idle_f0.webp'
                : `assets/images/characters/${id}_neutral.webp`;
            const talkKey = talking ? this._resolveTalkKey(id, pose) : null;
            const frames = talkKey ? speechTimings[talkKey] : null;
            const sheet = frames ? Sprites.get(`assets/images/characters/speech/${talkKey}.webp`) : null;

            let dy = 0;
            let sx = 1;
            let sy = 1;
            const tap = this.tapBursts.findLast((burst) => burst.target === (id === 'owner' ? 'owner' : 'customer'));
            const bounceStart = Math.max(bounceAt || 0, tap?.bornAt || 0);
            if (bounceStart) {
                const t = Math.min(1, Math.max(0, (now - bounceStart) / 240));
                if (t < 1) {
                    const arc = Math.sin(t * Math.PI);
                    dy = -arc * 6.5;
                    sy = 1 + arc * 0.042;
                    sx = 1 - arc * 0.018;
                }
            }

            ctx.save();
            ctx.translate(x + size * 0.5, y + size + dy);
            ctx.scale(flipX ? -sx : sx, sy);

            let eyeTile;
            if (sheet && Array.isArray(frames) && frames.length > 0) {
                const totalDur = frames[frames.length - 1] || 1;
                const elapsed = (((now - (bounceAt || 0)) % totalDur) + totalDur) % totalDur;
                let index = frames.findIndex((end) => elapsed < end);
                if (index < 0) index = frames.length - 1;
                const width = sheet.naturalWidth / frames.length;
                ctx.drawImage(sheet, index * width, 0, width, sheet.naturalHeight, -size / 2, -size, size, size);
                eyeTile = cutsceneEyes.poses[talkKey.slice(0, -'_talk'.length)];
            } else {
                const primary = Sprites.get(basePath);
                const img = primary || Sprites.get(fallbackPath);
                let portrait = this.slotCache.get(slotKey);
                if (img && portrait?.img !== img) {
                    const drawnPose = primary ? pose : (id === 'owner' ? 'idle' : 'neutral');
                    portrait = { img, eyeTile: cutsceneEyes.poses[`${id}_${drawnPose}`] };
                    this.slotCache.set(slotKey, portrait);
                }
                if (portrait) {
                    ctx.drawImage(portrait.img, -size / 2, -size, size, size);
                    eyeTile = portrait.eyeTile;
                }
            }
            // Both eyes share the portrait transform, including the owner's mirrored position.
            if (eyeSheet && eyeTile) {
                const [tile, left, top] = eyeTile;
                const { columns, tileWidth, tileHeight, portraitSize } = cutsceneEyes;
                const scale = size / portraitSize;
                ctx.drawImage(eyeSheet,
                    (tile % columns) * tileWidth, Math.floor(tile / columns) * tileHeight, tileWidth, tileHeight,
                    -size / 2 + left * scale, -size + top * scale, tileWidth * scale, tileHeight * scale);
            }
            ctx.restore();

            recordHit(
                id === 'owner' ? 'owner' : 'customer',
                x,
                y,
                size,
                size,
                AUDIO_PATHS.sfxButtonTap,
                exp === 'annoyed' ? 'assets/images/ui/icon_clock.webp' : 'assets/images/ui/icon_heart.webp'
            );
        };

        if (this.customer) {
            const cLeft = this.owner ? coreLeft + 56 : coreLeft + 188;
            drawTalkingCharacter(
                this.customer.id,
                'customer',
                cLeft,
                counterCharBottom - 356,
                356,
                this.customer.id.startsWith('guest_') ? 'neutral' : this.customer.expression,
                this.customer.talking,
                this.customer.bounceAt,
                false
            );
        }

        if (this.owner) {
            drawTalkingCharacter(
                'owner',
                'owner',
                coreLeft + 868,
                counterCharBottom - 356,
                356,
                this.owner.expression,
                this.owner.talking,
                this.owner.bounceAt,
                isTwoCharConversation
            );
        }

        if (counter) {
            drawSlotImg('counter', counter.sceneAsset, wideLeft, stageH - counterH, wideW, counterH);
        }

        if (counterLeft && !this.decorPositions?.counterLeft) {
            const lx = Math.max(8, coreLeft + 26);
            const ly = counterPropBottom - 118;
            const dur = counterLeft.id === 'top_lucky_cat' ? 360 : 760;
            const url = IDLE_COUNTER_LEFT.has(counterLeft.id) ? frameUrl(counterLeft, dur) : tapFrameUrl(counterLeft, 'counterLeft');
            drawShadow(lx + 59, ly + 114, 118);
            drawSlotImg('counterLeft', url, lx, ly, 118, 118, false, itemFallback(counterLeft));
            recordHit(
                'counterLeft',
                lx,
                ly,
                118,
                118,
                counterLeft.id === 'top_lucky_cat' ? AUDIO_PATHS.sfxPetPurr : AUDIO_PATHS.sfxButtonTap,
                'assets/images/ui/icon_heart.webp'
            );
        }

        if (counterRight && !this.decorPositions?.counterRight) {
            const rx = Math.min(stageW - 285, coreLeft + 972);
            const ry = counterPropBottom - 120;
            let url = tapFrameUrl(counterRight, 'counterRight');
            if (this.tipJarTier > 0 && counterRight.id === 'top_tip_jar') {
                url = `assets/images/restaurant/bank_tier_${this.tipJarTier}.webp`;
            } else if (ANIM_COUNTER_RIGHT.has(counterRight.id)) {
                url = frameUrl(counterRight, 360);
            }
            drawShadow(rx + 60, ry + 116, 120);
            drawSlotImg('counterRight', url, rx, ry, 120, 120, false, itemFallback(counterRight));
            recordHit('counterRight', rx, ry, 120, 120, AUDIO_PATHS.sfxCoinChime, 'assets/images/ui/icon_coin.webp');
        }

        if (pizzaBox) {
            const bx = Math.min(stageW - 154, coreLeft + 1110);
            const by = counterPropBottom - 4 - 130;
            drawShadow(bx + 73, by + 126, 146);
            drawSlotImg('pizzaBox', pizzaBox.sceneAsset, bx, by, 146, 130, false, 'assets/images/restaurant/box_kraft.webp');
            recordHit('pizzaBox', bx, by, 146, 130, AUDIO_PATHS.sfxBoxFold, 'assets/images/ui/icon_pizza.webp');
        }

        for (const b of this.tapBursts) {
            const t = Math.min(1, Math.max(0, (now - b.bornAt) / 660));
            const ease = 1 - Math.pow(1 - t, 3);
            ctx.save();
            ctx.globalAlpha = Math.max(0, 1 - t);
            drawSlotImg(null, b.iconPath, b.stageX - 18, b.stageY - ease * 36, 36, 36);
            ctx.restore();
        }

        ctx.restore();
    }
}
