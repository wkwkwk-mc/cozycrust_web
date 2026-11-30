import { AUDIO_PATHS, CozyAudio } from './audio';
import { Sprites } from './assets';

import speechTimings from './speechTimings.json';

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

        this.equippedDecor = {};
        this.resolvedDecor = {};
        this.tipJarTier = 0;
        this.customer = null;
        this.owner = null;
        this.seatedDiners = [];
        this.slotCache = new Map();

        this.cssW = 800;
        this.cssH = 450;
        this.dpr = Math.min(2, window.devicePixelRatio || 1);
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

        this._syncCanvasMetrics();
        if (typeof ResizeObserver !== 'undefined' && this.canvas) {
            this._resizeObserver = new ResizeObserver(() => this._syncCanvasMetrics());
            this._resizeObserver.observe(this.canvas);
        }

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
        this.dpr = Math.min(2, window.devicePixelRatio || 1);
        const targetW = Math.round(w * this.dpr);
        const targetH = Math.round(h * this.dpr);
        if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
            this.canvas.width = targetW;
            this.canvas.height = targetH;
        }
    }

    setSceneState({ equippedDecor, tipJarTier = 0, customer = null, owner = null, seatedDiners = [] }) {
        const prevCustomerId = this.customer?.id || null;
        this.equippedDecor = equippedDecor || {};
        this.tipJarTier = tipJarTier;
        this.customer = customer;
        this.owner = owner;
        this.seatedDiners = seatedDiners || [];

        const resolved = {};
        for (const slot of RENDER_SLOTS) {
            resolved[slot] = this.decorForSlot(slot, OPTIONAL_SLOTS.has(slot));
        }
        this.resolvedDecor = resolved;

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

        if (this.tipJarTier > 0) {
            queue(`assets/images/restaurant/bank_tier_${this.tipJarTier}.webp`);
        }

        if (this.customer?.id) {
            const pose = this.customer.expression || 'neutral';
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
            for (let f = 0; f < 4; f++) {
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
            this.update(dt, now);
            this.render(now);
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
        const px = e.clientX - rect.left;
        const py = e.clientY - rect.top;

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
        const stageW = screenAspect > coreW / stageH ? Math.min(wideW, Math.max(coreW, stageH * screenAspect)) : coreW;
        const coreLeft = (stageW - coreW) / 2;
        const wideLeft = (stageW - wideW) / 2;

        const scale = Math.min(cssW / stageW, cssH / stageH);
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
            this.hitBoxes.push({
                id,
                x: offsetX + sx * scale,
                y: offsetY + sy * scale,
                w: sw * scale,
                h: sh * scale,
                stageCenterX: sx + sw * 0.5,
                stageTopY: sy + 8,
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
            const burst = this.tapBursts.findLast((entry) => entry.target === target);
            const frame = burst ? 1 + Math.floor((now - burst.bornAt) / 110) : 0;
            return item.framePrefix && frame > 0 && frame < item.frameCount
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

        drawSlotImg('outside_street', 'assets/images/restaurant/outside_street_bg.webp', wideLeft, 0, wideW, stageH);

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

        if (floor) drawSlotImg('flooring', floor.sceneAsset, wideLeft, 0, wideW, stageH);
        if (wall) drawSlotImg('wallpaper', wall.sceneAsset, wideLeft, 0, wideW, stageH);

        if (this.sunbeamGrad) {
            ctx.fillStyle = this.sunbeamGrad;
            ctx.beginPath();
            ctx.moveTo(coreLeft + coreW * 0.30, stageH * 0.19);
            ctx.lineTo(coreLeft + coreW * 0.65, stageH * 0.19);
            ctx.lineTo(coreLeft + coreW * 0.73, stageH * 0.78);
            ctx.lineTo(coreLeft + coreW * 0.23, stageH * 0.78);
            ctx.closePath();
            ctx.fill();
        }

        if (windowLights) {
            drawSlotImg('windowLights', frameUrl(windowLights, 420), coreLeft + 374, 124, 466, 110, false, itemFallback(windowLights));
        } else {
            this.slotCache.delete('windowLights');
        }

        if (wallArt) {
            const artUrl = wallArt.id === 'art_neon_cat' ? frameUrl(wallArt, 460) : tapFrameUrl(wallArt, 'wallArt');
            drawSlotImg('wallArt', artUrl, coreLeft + 66, 118, 224, 172, false, itemFallback(wallArt));
            recordHit('wallArt', coreLeft + 66, 118, 224, 172, AUDIO_PATHS.sfxButtonTap, 'assets/images/ui/icon_star.webp');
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

        if (tables) {
            drawSlotImg('tables', tables.sceneAsset, coreLeft, 0, 1280, 720);
            const layout = TABLE_LAYOUTS[tables.id] || TABLE_LAYOUTS.default;
            let hasDiners = false;

            for (const g of this.seatedDiners) {
                if (g.seatIndex !== 0 && g.seatIndex !== 1) continue;
                hasDiners = true;
                const mirrored = g.seatIndex === 1;
                const center = layout.tabletop.x + g.seatIndex * layout.spacing;
                const seatX = center + (layout.seat.x - layout.tabletop.x) * (mirrored ? -1 : 1);
                const adult = g.characterId !== 'leo_kid';
                const size = adult ? 270 : 218;
                const spriteW = 280;
                const thighX = 110;
                const thighY = 202;
                const scaleFactor = size / spriteW;
                const top = layout.seat.y - thighY * scaleFactor;
                const left = coreLeft + seatX - (mirrored ? spriteW - thighX : thighX) * scaleFactor;
                const elapsed = (((now - (g.startedAt || 0) + g.seatIndex * 170) % EAT_CYCLE_MS) + EAT_CYCLE_MS) % EAT_CYCLE_MS;
                let acc = 0;
                let frameIdx = 0;
                for (let f = 0; f < EAT_HOLDS_MS.length; f++) {
                    acc += EAT_HOLDS_MS[f];
                    if (elapsed < acc) {
                        frameIdx = f;
                        break;
                    }
                }
                const visH = layout.booth ? layout.seat.y + 15 - top : size;
                ctx.save();
                ctx.beginPath();
                ctx.rect(left, top, size, visH);
                ctx.clip();
                drawSlotImg(
                    `diner_${g.seatIndex}_${g.characterId}`,
                    `assets/images/characters/${g.characterId}_eat_f${frameIdx}.webp`,
                    left,
                    top,
                    size,
                    size,
                    mirrored,
                    `assets/images/characters/${g.characterId}_eat_f0.webp`
                );
                ctx.restore();
            }

            if (hasDiners) {
                drawSlotImg('tables_front', `assets/images/restaurant/${tables.id}_front.webp`, coreLeft, 0, 1280, 720);
                for (const g of this.seatedDiners) {
                    if (g.seatIndex !== 0 && g.seatIndex !== 1) continue;
                    const bSize = 56;
                    const artCenterY = (109 + 244) / (2 * 256);
                    const bx = coreLeft + layout.tabletop.x + g.seatIndex * layout.spacing - bSize / 2;
                    const by = layout.tabletop.y - bSize * artCenterY;
                    drawSlotImg(
                        `diner_box_${g.seatIndex}`,
                        g.pizzaBoxAsset || 'assets/images/restaurant/box_kraft.webp',
                        bx,
                        by,
                        bSize,
                        bSize,
                        false,
                        'assets/images/restaurant/box_kraft.webp'
                    );
                }
            }
        }

        const drawShadow = (cx, y, w) => {
            ctx.fillStyle = 'rgba(58, 46, 52, 0.24)';
            ctx.beginPath();
            ctx.ellipse(cx, y, w * 0.36, 7, 0, 0, Math.PI * 2);
            ctx.fill();
        };

        if (floorSign) {
            drawShadow(coreLeft + 1134 + 66, 376 + 136, 132);
            drawSlotImg('floorSign', floorSign.sceneAsset, coreLeft + 1134, 376, 132, 144, false, itemFallback(floorSign));
        } else {
            this.slotCache.delete('floorSign');
        }

        if (pet && pet.framePrefix) {
            drawShadow(coreLeft + 694 + 62, 248 + 118, 124);
            drawSlotImg('pet', frameUrl(pet, 460), coreLeft + 694, 248, 124, 124, false, `${pet.framePrefix}0.webp`);
            recordHit('pet', coreLeft + 694, 248, 124, 124, AUDIO_PATHS.sfxPetPurr, 'assets/images/ui/icon_heart.webp');
        } else {
            this.slotCache.delete('pet');
        }

        const counterH = 186;
        const counterCharBottom = stageH - (counterH - 22);
        const counterPropBottom = stageH - (counterH - 22);

        if (mascot && mascot.framePrefix) {
            const mx = coreLeft + 888;
            const my = stageH - (counterH - 36) - 342;
            drawShadow(mx + 112, my + 334, 224);
            drawSlotImg('mascot', tapFrameUrl(mascot, 'mascot'), mx, my, 268, 342, false, `${mascot.framePrefix}0.webp`);
            recordHit('mascot', mx, my, 268, 342, AUDIO_PATHS.sfxCoinChime, 'assets/images/ui/icon_star.webp');
        } else {
            this.slotCache.delete('mascot');
        }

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

            if (sheet && Array.isArray(frames) && frames.length > 0) {
                const totalDur = frames[frames.length - 1] || 1;
                const elapsed = (((now - (bounceAt || 0)) % totalDur) + totalDur) % totalDur;
                let index = frames.findIndex((end) => elapsed < end);
                if (index < 0) index = frames.length - 1;
                const width = sheet.naturalWidth / frames.length;
                ctx.drawImage(sheet, index * width, 0, width, sheet.naturalHeight, -size / 2, -size, size, size);
            } else {
                let img = Sprites.getWithFallback(basePath, fallbackPath);
                if (img) {
                    this.slotCache.set(slotKey, img);
                } else {
                    img = this.slotCache.get(slotKey) || null;
                }
                if (img) {
                    ctx.drawImage(img, -size / 2, -size, size, size);
                }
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

        const isTwoCharConversation = Boolean(this.customer && this.owner);

        if (this.customer) {
            const cLeft = this.owner ? coreLeft + 56 : coreLeft + 188;
            drawTalkingCharacter(
                this.customer.id,
                'customer',
                cLeft,
                counterCharBottom - 356,
                356,
                this.customer.expression,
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

        if (counterLeft) {
            const lx = coreLeft + 26;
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

        if (counterRight) {
            const rx = coreLeft + 972;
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
            const bx = coreLeft + 1110;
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