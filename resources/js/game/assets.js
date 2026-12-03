class SpriteCache {
    constructor() {
        this.images = new Map();
        this.pending = new Map();
        this.failedAt = new Map();
        this.speechSheets = [];
    }

    normalizePath(path) {
        if (!path) return '';
        return path.startsWith('/') ? path : `/${path}`;
    }

    isReady(path) {
        const key = this.normalizePath(path);
        const img = this.images.get(key);
        return Boolean(img && img.complete && img.naturalWidth > 0);
    }

    areAllReady(paths) {
        if (!Array.isArray(paths) || paths.length === 0) return false;
        let allReady = true;
        for (const p of paths) {
            if (!this.isReady(p)) {
                allReady = false;
                const key = this.normalizePath(p);
                if (key && !this.pending.has(key) && !this._inFailureCooldown(key)) {
                    this.load(key).catch(() => {});
                }
            }
        }
        return allReady;
    }

    _inFailureCooldown(key) {
        const ts = this.failedAt.get(key);
        if (!ts) return false;
        if (performance.now() - ts > 5000) {
            this.failedAt.delete(key);
            return false;
        }
        return true;
    }

    get(path) {
        const key = this.normalizePath(path);
        if (!key) return null;
        const img = this.images.get(key);
        if (img && img.complete && img.naturalWidth > 0) return img;
        if (!this.pending.has(key) && !this.images.has(key) && !this._inFailureCooldown(key)) {
            this.load(key).catch(() => {});
        }
        return null;
    }

    getWithFallback(path, fallbackPath = null) {
        const primary = this.get(path);
        if (primary) return primary;
        if (fallbackPath && fallbackPath !== path) {
            return this.get(fallbackPath);
        }
        return null;
    }

    load(path, timeoutMs = 12000) {
        const key = this.normalizePath(path);
        if (!key) return Promise.resolve(null);
        if (this.images.has(key)) return Promise.resolve(this.images.get(key));
        if (this._inFailureCooldown(key)) return Promise.resolve(null);
        if (this.pending.has(key)) return this.pending.get(key);

        const p = new Promise((resolve) => {
            const img = new Image();
            img.decoding = 'async';
            let settled = false;

            const finish = (result) => {
                if (settled) return;
                settled = true;
                clearTimeout(timer);
                this.pending.delete(key);
                if (result && result.naturalWidth > 0) {
                    this.failedAt.delete(key);
                    this.images.set(key, result);
                    // Each speech sheet decodes to 2.25 MiB. Keep recent conversations available.
                    if (key.includes('/characters/speech/')) {
                        this.speechSheets.push(key);
                        if (this.speechSheets.length > 8) this.images.delete(this.speechSheets.shift());
                    }
                    resolve(result);
                } else {
                    this.failedAt.set(key, performance.now());
                    resolve(null);
                }
            };

            const timer = setTimeout(() => finish(null), timeoutMs);

            img.onload = () => {
                if (typeof img.decode === 'function') {
                    img.decode().then(() => finish(img)).catch(() => finish(img));
                } else {
                    finish(img);
                }
            };
            img.onerror = () => finish(null);
            img.src = versionedAssetUrl(key);
        });

        this.pending.set(key, p);
        return p;
    }

    async preloadBatch(paths, onProgress = null, concurrency = 8) {
        const unique = [...new Set(paths.filter(Boolean).map((p) => this.normalizePath(p)))];
        const total = unique.length;
        if (total === 0) {
            if (onProgress) onProgress(0, 0);
            return;
        }

        let done = 0;
        let cursor = 0;
        const workerCount = Math.min(Math.max(1, concurrency), total);

        const worker = async () => {
            while (cursor < total) {
                const idx = cursor++;
                await this.load(unique[idx]);
                done++;
                if (onProgress) onProgress(done, total);
            }
        };

        await Promise.all(Array.from({ length: workerCount }, () => worker()));
    }
}

export const Sprites = new SpriteCache();

export function versionedAssetUrl(path) {
    if (!path) return '';
    const key = path.startsWith('/') ? path : `/${path}`;
    if (key.includes('?')) return key;
    if (key.includes('/characters/speech/') || /\/characters\/(?:\w+_(?:neutral|happy|annoyed|thinking|surprised)|main_chef_half_(?:idle|happy)_f0)\.webp$/.test(key)) {
        return `${key}?v=8`;
    }
    if (key.includes('/characters/guest_')) {
        return `${key}?v=7`;
    }
    if (
        key.includes('/assets/images/kitchen/')
        || key.includes('/assets/images/restaurant/')
        || key.includes('/assets/images/ingredients/side_')
        || key.includes('/assets/images/ui/garden_')
    ) {
        return `${key}?v=11`;
    }
    return key;
}

export function personalizeText(raw, state) {
    if (!raw) return '';
    const player = state?.displayPlayerName || 'Chef';
    const shop = state?.displayPizzeriaName || 'Cozy Crust';
    let out = String(raw)
        .replaceAll('{player}', player)
        .replaceAll('{{playerName}}', player)
        .replaceAll('{shop}', shop)
        .replaceAll('{{pizzeriaName}}', shop);
    if (shop !== 'Cozy Crust') {
        out = out.replaceAll('Cozy Crust', shop).replaceAll('COZY CRUST', shop.toUpperCase());
    }
    return out;
}

export function speakerNameFor(rawSpeaker, state) {
    if (rawSpeaker === 'You' || rawSpeaker === 'Chef' || rawSpeaker === '{player}') {
        return state?.displayPlayerName || 'Chef';
    }
    return personalizeText(rawSpeaker, state);
}

export function escapeHtml(str) {
    return String(str ?? '')
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#39;');
}

const ZONE_LABELS = {
    full: 'Whole Pizza',
    leftHalf: 'Left Half',
    rightHalf: 'Right Half',
    topLeft: 'Top Left',
    topRight: 'Top Right',
    bottomLeft: 'Bottom Left',
    bottomRight: 'Bottom Right',
};

export function formatZoneLabel(zone) {
    return ZONE_LABELS[zone] || String(zone || '');
}

export function coinIconHtml(sizeClass = 'w-3.5 h-3.5') {
    return `<img src="/assets/images/ui/icon_coin.webp" alt="coins" class="${sizeClass} inline-block align-[-2px] shrink-0">`;
}

export function gemIconHtml(sizeClass = 'w-3.5 h-3.5') {
    return `<img src="/assets/images/ui/icon_gem.webp" alt="gems" class="${sizeClass} inline-block align-[-2px] shrink-0">`;
}

export function formatCurrencyHtml(coins = 0, gems = 0, { zeroLabel = '', plus = false, sizeClass = 'w-3.5 h-3.5' } = {}) {
    const c = Number(coins || 0);
    const g = Number(gems || 0);
    const parts = [];
    if (c > 0) {
        parts.push(`<span class="inline-flex items-center gap-0.5">${plus ? '+' : ''}${c}${coinIconHtml(sizeClass)}</span>`);
    }
    if (g > 0) {
        parts.push(`<span class="inline-flex items-center gap-0.5">${plus ? '+' : ''}${g}${gemIconHtml(sizeClass)}</span>`);
    }
    if (parts.length === 0) return escapeHtml(zeroLabel);
    return `<span class="inline-flex items-center gap-1">${parts.join(' ')}</span>`;
}
