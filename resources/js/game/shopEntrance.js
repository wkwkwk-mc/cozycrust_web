import { Sprites } from './assets.js';
import { CozyAudio } from './audio.js';
import { isGameGateBlocking } from './fullscreen.js';

// The same door leaf and hinge are present in all 1920 × 720 wallpaper variants.
const DOOR = { x: 1273, y: 131, width: 163, height: 354 };
const DOOR_STRIPS = 32;
const MAX_SWING_RAD = 74 * Math.PI / 180;
const PERSPECTIVE_FOCAL = 1650;
const PIZZAS = [
    'pepperoni_classic',
    'veggie_garden',
    'classic_cheese',
    'margherita',
    'supreme_house',
    'sweet_island',
    'green_pesto',
    'forest_mushroom',
].map(id => `assets/images/ui/recipe_${id}.webp`);
const FLOOD_COLS = 8;
const FLOOD_ROWS = 5;
const FLOOD_COUNT = FLOOD_COLS * FLOOD_ROWS;
const ENTRANCE_MS = 1850;
const FLOOD_MS = 1150;

const clamp = value => Math.min(1, Math.max(0, value));
const easeInOut = value => {
    const t = clamp(value);
    return t * t * (3 - 2 * t);
};
const easeOutCubic = value => {
    const t = 1 - clamp(value);
    return 1 - t * t * t;
};
const easeInOutSine = value => {
    const t = clamp(value);
    return 0.5 - 0.5 * Math.cos(Math.PI * t);
};

function drawPoseFrame(ctx, guest, frame, x, feet, scale = 1) {
    if (!guest.sprite) return;
    const frames = Math.max(1, guest.frames || 1);
    const clampedFrame = Math.min(frames - 1, Math.max(0, frame));
    const width = guest.sprite.naturalWidth / frames;
    const height = guest.sprite.naturalHeight;
    const drawHeight = guest.height * scale;
    const drawWidth = drawHeight * width / height;
    ctx.drawImage(
        guest.sprite,
        clampedFrame * width,
        0,
        width,
        height,
        x - drawWidth / 2,
        feet - drawHeight,
        drawWidth,
        drawHeight
    );
}

// Solid opaque keyframe selection matched to the door mechanics — zero alpha-crossfade blinking or ghost limbs.
function selectPoseFrame(guest, t) {
    if (t < 0.14) return 0;
    if (t < 0.48) return guest.pushFrame;
    if (t < 0.78) return guest.stepFrame;
    return Math.max(0, (guest.frames || 1) - 1);
}

function drawSwingingDoor(ctx, wall, swing) {
    const angle = swing * MAX_SWING_RAD;
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);

    let prevScreenX = null;
    let prevSrcU = 0;
    let prevH = DOOR.height;
    let leadX = 0;
    let leadH = DOOR.height;

    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    for (let i = 0; i <= DOOR_STRIPS; i++) {
        const u = i / DOOR_STRIPS;
        const distance = DOOR.width * (1 - u);
        const perspective = PERSPECTIVE_FOCAL / (PERSPECTIVE_FOCAL - distance * sinA);
        const ex = DOOR.width - distance * cosA * perspective;
        const eh = DOOR.height * perspective;
        const screenX = Math.round(DOOR.x + ex);

        if (i === 0) {
            leadX = ex;
            leadH = eh;
            prevScreenX = screenX;
            prevSrcU = u;
            prevH = eh;
            continue;
        }

        // Exact contiguous integer columns: zero gaps and zero double-blended semi-transparent glass seams.
        const colW = screenX - prevScreenX;
        if (colW > 0) {
            const sx = DOOR.x + prevSrcU * DOOR.width;
            const sw = Math.max(0.5, (u - prevSrcU) * DOOR.width);
            const h = (prevH + eh) * 0.5;
            ctx.drawImage(
                wall,
                sx,
                DOOR.y,
                sw,
                DOOR.height,
                prevScreenX,
                DOOR.y + (DOOR.height - h) * 0.5,
                colW,
                h
            );
            prevScreenX = screenX;
            prevSrcU = u;
            prevH = eh;
        }
    }

    const leadTop = DOOR.y + (DOOR.height - leadH) * 0.5;
    const leadScreenX = Math.round(DOOR.x + leadX);

    // Crisp subtle wood edge on the leading stile matching the room's warm line art.
    if (sinA > 0.05) {
        const edgeW = Math.min(4.5, 4.5 * sinA);
        ctx.fillStyle = '#8c5a32';
        ctx.fillRect(leadScreenX - edgeW, leadTop, edgeW + 0.5, leadH);
        ctx.strokeStyle = 'rgba(58, 46, 52, 0.55)';
        ctx.lineWidth = 1.25;
        ctx.strokeRect(leadScreenX - edgeW, leadTop, edgeW, leadH);
    }

    // Subtle soft shading on the angled panel so the swing reads naturally.
    ctx.beginPath();
    ctx.moveTo(leadScreenX, leadTop);
    ctx.lineTo(DOOR.x + DOOR.width, DOOR.y);
    ctx.lineTo(DOOR.x + DOOR.width, DOOR.y + DOOR.height);
    ctx.lineTo(leadScreenX, leadTop + leadH);
    ctx.closePath();
    ctx.fillStyle = `rgba(42, 26, 18, ${(0.08 * sinA).toFixed(3)})`;
    ctx.fill();
    ctx.restore();
}

export function drawEntranceWall(ctx, wall, guest) {
    guest.matrix = ctx.getTransform();
    guest.wall = wall || null;
    const rawTime = Number(guest.motion?.currentTime || 0);
    const t = guest.progress = guest.reduced ? 1 : clamp(rawTime / guest.duration);

    // Continuous sub-frame door swing: smooth push-open (0.12..0.50), brief hold, soft close (0.64..0.96).
    const openT = easeOutCubic((t - 0.12) / 0.38);
    const closeT = easeInOutSine((t - 0.64) / 0.32);
    const swing = guest.swing = openT * (1 - closeT);

    if (t < 0.48) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(DOOR.x, DOOR.y, DOOR.width, DOOR.height);
        ctx.clip();
        const u = easeInOut(t / 0.48);
        const x = 1296 + 36 * u;
        const bob = -2.0 * Math.abs(Math.sin(t / 0.48 * Math.PI * 2));
        const feet = 480 + 5 * u + bob;
        const depthScale = 0.93 + 0.03 * u;
        drawPoseFrame(ctx, guest, selectPoseFrame(guest, t), x, feet, depthScale);
        ctx.restore();
    }
    if (!wall) return;

    if (swing <= 0.001) {
        ctx.drawImage(wall, 0, 0, 1920, 720);
        return;
    }

    // Draw the static back wall with the doorway opening cut out; the swinging door leaf renders unclipped in drawEntranceGuest.
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, 1920, 720);
    ctx.rect(DOOR.x, DOOR.y, DOOR.width, DOOR.height);
    ctx.clip('evenodd');
    ctx.drawImage(wall, 0, 0, 1920, 720);
    ctx.restore();
}

// Paint outside the back-wall clip so both the swinging door bottom edge and the stepping customer cross smoothly onto the expanded floor.
export function drawEntranceGuest(ctx, guest, dpr) {
    if (!guest.matrix) return;
    const matrix = guest.matrix;
    const t = guest.progress;

    ctx.save();
    ctx.setTransform(matrix);

    if (guest.wall && guest.swing > 0.001) {
        drawSwingingDoor(ctx, guest.wall, guest.swing);
    }

    if (t >= 0.48) {
        const step = easeInOut((t - 0.48) / 0.36);
        const x = 1332 + 14 * step;
        const feet = 485 + 56 * step - 3.0 * Math.sin(Math.PI * step);
        const depthScale = 0.96 + 0.10 * step;

        // Soft floor contact shadow once the customer steps onto the dining floor.
        ctx.fillStyle = `rgba(58, 46, 52, ${(0.22 * step).toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(x, feet - 3, 42 * depthScale, 8.5 * depthScale, 0, 0, Math.PI * 2);
        ctx.fill();

        drawPoseFrame(ctx, guest, selectPoseFrame(guest, t), x, feet, depthScale);

        const left = Math.round((matrix.a * x + matrix.e) / dpr);
        const top = Math.round((matrix.d * (feet - guest.height * depthScale) + matrix.f) / dpr) - 6;
        if (left !== guest.left || top !== guest.top) {
            guest.marker.style.left = `${left}px`;
            guest.marker.style.top = `${top}px`;
            guest.left = left;
            guest.top = top;
        }
    }

    ctx.restore();
}

function preparePizzas(layer, images) {
    const grid = layer.querySelector('.entry-pizzas');
    const cells = [];
    for (let i = 0; i < FLOOD_COUNT && images.length; i++) {
        const cell = document.createElement('div');
        const image = images[(i * 3 + Math.floor(i / FLOOD_COLS) * 2) % images.length].cloneNode();
        image.alt = '';
        cell.append(image);
        cells.push(cell);
    }
    grid.replaceChildren(...cells);
    return cells;
}

function waitForGreeting(button, signal) {
    return new Promise(resolve => {
        function finish() {
            button.removeEventListener('click', finish);
            signal.removeEventListener('abort', finish);
            button.classList.add('hidden');
            resolve();
        }
        button.addEventListener('click', finish);
        signal.addEventListener('abort', finish, { once: true });
        button.classList.remove('hidden');
        button.focus({ preventScroll: true });
    });
}

function popPizzas(grid, cells, reduced, animate, scheduleBubble) {
    const full = 'scale(1)';
    const empty = 'scale(0)';
    const maxDiag = (FLOOD_COLS - 1) + (FLOOD_ROWS - 1);
    for (const [i, cell] of cells.entries()) {
        const diag = (i % FLOOD_COLS) + Math.floor(i / FLOOD_COLS);
        const start = 0.01 + 0.21 * (diag / maxDiag);
        animate(cell.firstChild, reduced ? [{ transform: full }, { transform: full }] : [
            { transform: empty, offset: 0 },
            { transform: empty, offset: start, easing: 'ease-out' },
            { transform: 'scale(1.06)', offset: start + 0.13 },
            { transform: full, offset: start + 0.17 },
            { transform: full, offset: 1 - start - 0.17 },
            { transform: 'scale(1.06)', offset: 1 - start - 0.13, easing: 'ease-in' },
            { transform: empty, offset: 1 - start },
            { transform: empty, offset: 1 },
        ], FLOOD_MS);
    }
    if (reduced || !cells.length) {
        if (!cells.length) grid.style.background = '#f4c982';
        animate(grid, [{ opacity: 0 }, { opacity: 1, offset: 0.42 }, { opacity: 1, offset: 0.58 }, { opacity: 0 }], FLOOD_MS);
    }

    if (!reduced && scheduleBubble) {
        // Rising bubble pops as the pizzas flood in across the diagonals.
        const popInOffsets = [0.02, 0.08, 0.14, 0.20, 0.26, 0.32, 0.38];
        popInOffsets.forEach((ratio, idx) => {
            scheduleBubble(ratio * FLOOD_MS, 0.86 + idx * 0.085, 0.72);
        });
        // Soft descending bubbles as the pizzas pop away to reveal the counter.
        const popOutOffsets = [0.58, 0.66, 0.74, 0.82, 0.90];
        popOutOffsets.forEach((ratio, idx) => {
            scheduleBubble(ratio * FLOOD_MS, 1.24 - idx * 0.085, 0.52);
        });
    }
}

export async function playShopEntrance(layer, renderer, customer, signal, admit, revealCounter) {
    const marker = layer.querySelector('#btn-greet-arrival');
    const grid = layer.querySelector('.entry-pizzas');
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const animations = [];
    const sfxTimers = [];
    const modal = document.getElementById('cozy-modal-backdrop');
    const paused = () => (modal && !modal.classList.contains('hidden')) || isGameGateBlocking();
    const animate = (el, frames, duration) => {
        const animation = el.animate(frames, { duration, fill: 'both' });
        if (paused()) animation.pause();
        animations.push(animation);
        return animation;
    };
    const scheduleBubble = (delayMs, pitch, vol) => {
        const id = setTimeout(() => {
            if (!signal.aborted && !paused()) {
                CozyAudio.playBubblePop(pitch, vol);
            }
        }, Math.max(0, Math.round(delayMs)));
        sfxTimers.push(id);
    };
    const syncPauseState = () => {
        for (const animation of animations) {
            if (paused() && animation.playState === 'running') animation.pause();
            else if (!paused() && animation.playState === 'paused') animation.play();
        }
    };
    const observer = new MutationObserver(syncPauseState);
    const cancel = () => {
        animations.forEach(animation => animation.cancel());
        sfxTimers.forEach(id => clearTimeout(id));
        sfxTimers.length = 0;
    };
    const [actor, portrait, ...pizzas] = await Promise.all([
        `assets/images/characters/${customer.id}_entry.webp`,
        `assets/images/characters/${customer.id}_neutral.webp`,
        ...PIZZAS,
    ].map(path => Sprites.load(path)));
    if (signal.aborted) return;

    signal.addEventListener('abort', cancel, { once: true });
    window.addEventListener('cozy:gate-change', syncPauseState);
    if (modal) observer.observe(modal, { attributes: true, attributeFilter: ['class'] });
    try {
        marker.setAttribute('aria-label', `Greet ${customer.name || 'customer'}`);
        const cells = preparePizzas(layer, pizzas.filter(Boolean));
        layer.classList.remove('hidden');
        const duration = reduced ? 160 : ENTRANCE_MS;
        const motion = animate(layer, [], duration);
        // Older cached two-pose sheets and a portrait fallback can also use the same doorway.
        const frames = actor ? Math.max(1, Math.round(actor.naturalWidth / (actor.naturalHeight * 2 / 3))) : 1;
        renderer.arrival = {
            motion, duration, reduced, marker, frames,
            sprite: actor || portrait, height: customer.id === 'leo_kid' ? 206 : 274,
            pushFrame: frames >= 4 ? 1 : 0, stepFrame: Math.max(0, frames - 2),
        };
        await motion.finished;
        if (signal.aborted) return;
        renderer.render(performance.now());
        await waitForGreeting(marker, signal);
        if (signal.aborted) return;
        admit();

        document.body.classList.add('pizza-transition');
        popPizzas(grid, cells, reduced, animate, scheduleBubble);
        const covered = animate(layer, [], FLOOD_MS * 0.48);
        const finished = animate(layer, [], FLOOD_MS);
        await covered.finished;
        if (signal.aborted) return;
        renderer.arrival = null;
        revealCounter();
        await finished.finished;
    } catch (error) {
        if (!signal.aborted) throw error;
    } finally {
        renderer.arrival = null;
        cancel();
        signal.removeEventListener('abort', cancel);
        window.removeEventListener('cozy:gate-change', syncPauseState);
        observer.disconnect();
        grid.replaceChildren();
        grid.style.background = '';
        marker.classList.add('hidden');
        layer.classList.add('hidden');
        document.body.classList.remove('pizza-transition');
    }
}
