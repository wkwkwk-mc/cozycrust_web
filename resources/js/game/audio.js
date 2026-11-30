export const AUDIO_PATHS = {
    bgmFloor: '/assets/audio/bgm_floor.wav',
    bgmStory: '/assets/audio/bgm_story.wav',
    bgmKitchen: '/assets/audio/bgm_kitchen.wav',
    sfxBlipLow: '/assets/audio/sfx_blip_low.wav',
    sfxBlipMid: '/assets/audio/sfx_blip_mid.wav',
    sfxBlipHigh: '/assets/audio/sfx_blip_high.wav',
    sfxDoughPat: '/assets/audio/sfx_dough_pat.wav',
    sfxSauceSpread: '/assets/audio/sfx_sauce_spread.wav',
    sfxCheeseSprinkle: '/assets/audio/sfx_cheese_sprinkle.wav',
    sfxToppingPop: '/assets/audio/sfx_topping_pop.wav',
    sfxOvenDoor: '/assets/audio/sfx_oven_door.wav',
    sfxOvenSizzle: '/assets/audio/sfx_oven_sizzle.wav',
    sfxOvenDing: '/assets/audio/sfx_oven_ding.wav',
    sfxSliceCut: '/assets/audio/sfx_slice_cut.wav',
    sfxSliceCrunch: '/assets/audio/sfx_slice_crunch.wav',
    sfxBoxFold: '/assets/audio/sfx_box_fold.wav',
    sfxPetPurr: '/assets/audio/sfx_pet_purr.wav',
    sfxCoinChime: '/assets/audio/sfx_coin_chime.wav',
    sfxButtonTap: '/assets/audio/sfx_button_tap.wav',
    sfxUnlockFanfare: '/assets/audio/sfx_unlock_fanfare.wav',
};

const MIN_REPLAY_GAP_MS = {
    [AUDIO_PATHS.sfxToppingPop]: 55,
    [AUDIO_PATHS.sfxButtonTap]: 40,
    [AUDIO_PATHS.sfxSauceSpread]: 140,
    [AUDIO_PATHS.sfxCheeseSprinkle]: 140,
};

class CozyAudioService {
    constructor() {
        this.ctx = null;
        this.bgmGain = null;
        this.sfxGain = null;
        this.buffers = new Map();
        this.loading = new Map();
        this.currentBgmUrl = null;
        this.bgmSource = null;
        this.lastAssetPlayMs = new Map();
        this.lastVoiceMs = 0;
        this.unlocked = false;
        this.appPaused = false;
        this.settings = {
            bgmVolume: 0.46,
            sfxVolume: 1.0,
            bgmMuted: false,
            sfxMuted: false,
            textSpeed: 1.0,
            hapticsEnabled: true,
            screenShakeEnabled: true,
        };

        document.addEventListener('visibilitychange', () => {
            this.setAppPaused(document.hidden);
        });

        const autoUnlock = () => {
            if (!this.unlocked) {
                this.unlock();
            }
        };
        window.addEventListener('pointerdown', autoUnlock, { passive: true, once: true });
        window.addEventListener('keydown', autoUnlock, { passive: true, once: true });
    }

    ensureContext() {
        if (!this.ctx) {
            const Ctx = window.AudioContext || window.webkitAudioContext;
            if (!Ctx) return null;
            this.ctx = new Ctx({ latencyHint: 'interactive' });
            this.bgmGain = this.ctx.createGain();
            this.sfxGain = this.ctx.createGain();
            this.bgmGain.connect(this.ctx.destination);
            this.sfxGain.connect(this.ctx.destination);
            this.syncGains();
        }
        return this.ctx;
    }

    async unlock() {
        const ctx = this.ensureContext();
        if (!ctx) return;
        if (ctx.state === 'suspended') {
            try {
                await ctx.resume();
            } catch (_) {}
        }
        this.unlocked = true;
        if (this.currentBgmUrl && !this.bgmSource && !this.settings.bgmMuted) {
            this.playBgm(this.currentBgmUrl);
        }
    }

    async preloadAll(onProgress = null, concurrency = 6) {
        const list = Object.values(AUDIO_PATHS);
        const total = list.length;
        let done = 0;
        let cursor = 0;
        const workerCount = Math.min(Math.max(1, concurrency), total);

        const worker = async () => {
            while (cursor < total) {
                const idx = cursor++;
                try {
                    await this.loadBuffer(list[idx]);
                } catch (_) {}
                done++;
                if (onProgress) onProgress(done, total);
            }
        };

        await Promise.all(Array.from({ length: workerCount }, () => worker()));
    }

    async loadBuffer(url) {
        if (this.buffers.has(url)) return this.buffers.get(url);
        if (this.loading.has(url)) return this.loading.get(url);

        const promise = (async () => {
            const ctx = this.ensureContext();
            if (!ctx) return null;
            const res = await fetch(url);
            if (!res.ok) return null;
            const arr = await res.arrayBuffer();
            const buf = await ctx.decodeAudioData(arr);
            this.buffers.set(url, buf);
            return buf;
        })();

        this.loading.set(url, promise);
        try {
            return await promise;
        } finally {
            this.loading.delete(url);
        }
    }

    effectiveBgmVolume() {
        if (this.settings.bgmMuted || this.appPaused) return 0;
        return Math.min(0.85, Math.max(0, Number(this.settings.bgmVolume ?? 0.46) * 0.68));
    }

    syncGains() {
        if (!this.ctx || !this.bgmGain || !this.sfxGain) return;
        const now = this.ctx.currentTime;
        this.bgmGain.gain.setTargetAtTime(this.effectiveBgmVolume(), now, 0.04);
        const sfxVol = this.settings.sfxMuted ? 0 : Math.min(1, Math.max(0, Number(this.settings.sfxVolume ?? 1.0)));
        this.sfxGain.gain.setTargetAtTime(sfxVol, now, 0.02);
    }

    applySettings(next) {
        this.settings = { ...this.settings, ...next };
        this.syncGains();
        if (this.settings.bgmMuted) {
            this.stopBgmNode();
        } else if (this.currentBgmUrl && !this.bgmSource && this.unlocked && !this.appPaused) {
            this.playBgm(this.currentBgmUrl);
        }
    }

    setAppPaused(paused) {
        this.appPaused = paused;
        if (!this.ctx) return;
        if (paused) {
            this.ctx.suspend().catch(() => {});
        } else {
            this.ctx.resume().catch(() => {});
            this.syncGains();
        }
    }

    stopBgmNode() {
        if (this.bgmSource) {
            try {
                this.bgmSource.stop();
                this.bgmSource.disconnect();
            } catch (_) {}
            this.bgmSource = null;
        }
    }

    _startBgmBuffer(ctx, buf) {
        this.stopBgmNode();
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.loop = true;
        src.connect(this.bgmGain);
        src.start(0);
        this.bgmSource = src;
        this.syncGains();
    }

    playBgm(url) {
        if (this.currentBgmUrl === url && this.bgmSource) {
            this.syncGains();
            return;
        }
        this.currentBgmUrl = url;
        this.stopBgmNode();
        if (this.settings.bgmMuted || this.effectiveBgmVolume() <= 0.004) return;

        const ctx = this.ensureContext();
        if (!ctx || !this.unlocked) return;
        if (ctx.state === 'suspended') {
            ctx.resume().catch(() => {});
        }

        const cached = this.buffers.get(url);
        if (cached) {
            this._startBgmBuffer(ctx, cached);
            return;
        }

        this.loadBuffer(url)
            .then((buf) => {
                if (!buf || this.currentBgmUrl !== url || this.settings.bgmMuted) return;
                this._startBgmBuffer(ctx, buf);
            })
            .catch(() => {});
    }

    _startSfxBuffer(ctx, buf, volumeScale) {
        const src = ctx.createBufferSource();
        src.buffer = buf;
        const clamped = Math.min(1, Math.max(0, volumeScale));
        if (clamped >= 0.99) {
            src.connect(this.sfxGain);
            src.onended = () => {
                try { src.disconnect(); } catch (_) {}
            };
        } else {
            const gain = ctx.createGain();
            gain.gain.value = clamped;
            src.connect(gain);
            gain.connect(this.sfxGain);
            src.onended = () => {
                try {
                    src.disconnect();
                    gain.disconnect();
                } catch (_) {}
            };
        }
        src.start(0);
    }

    playSfx(url, volumeScale = 1.0) {
        if (this.settings.sfxMuted || this.settings.sfxVolume <= 0.01) return;
        const ctx = this.ensureContext();
        if (!ctx) return;
        if (ctx.state === 'suspended') {
            ctx.resume().catch(() => {});
        }

        const nowMs = performance.now();
        const gap = MIN_REPLAY_GAP_MS[url] || 0;
        if (gap > 0) {
            const last = this.lastAssetPlayMs.get(url) || 0;
            if (nowMs - last < gap) return;
            this.lastAssetPlayMs.set(url, nowMs);
        }

        const cached = this.buffers.get(url);
        if (cached) {
            this._startSfxBuffer(ctx, cached, volumeScale);
            return;
        }

        this.loadBuffer(url)
            .then((buf) => {
                if (buf && !this.settings.sfxMuted) {
                    this._startSfxBuffer(ctx, buf, volumeScale);
                }
            })
            .catch(() => {});
    }

    playVoiceBlip(pitch = 'mid') {
        const now = performance.now();
        if (now - this.lastVoiceMs < 82) return;
        this.lastVoiceMs = now;
        const url =
            pitch === 'low'
                ? AUDIO_PATHS.sfxBlipLow
                : pitch === 'high'
                ? AUDIO_PATHS.sfxBlipHigh
                : AUDIO_PATHS.sfxBlipMid;
        this.playSfx(url, 0.7);
    }

    haptic(heavy = false) {
        if (!this.settings.hapticsEnabled) return;
        try {
            if (navigator.vibrate) {
                navigator.vibrate(heavy ? 18 : 8);
            }
        } catch (_) {}
    }
}

export const CozyAudio = new CozyAudioService();