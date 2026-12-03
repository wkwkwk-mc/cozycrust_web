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
        this.ambientGain = null;
        this.ambientSceneGain = null;
        this.ambientSource = null;
        this.ambientFilter = null;
        this.ambientScene = 'none';
        this.ambientIntensity = 0;
        this.ambientCrackleTimer = null;
        this.noiseBuffer = null;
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
            ambientVolume: 0.45,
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
            this.ambientGain = this.ctx.createGain();
            this.bgmGain.connect(this.ctx.destination);
            this.sfxGain.connect(this.ctx.destination);
            this.ambientGain.connect(this.ctx.destination);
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
        if (this.ambientScene && this.ambientScene !== 'none') {
            this.setAmbientScene(this.ambientScene, this.ambientIntensity);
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

    effectiveAmbientVolume() {
        if (this.settings.sfxMuted || this.appPaused) return 0;
        return Math.min(0.45, Math.max(0, Number(this.settings.ambientVolume ?? 0.45) * 0.34));
    }

    syncGains() {
        if (!this.ctx || !this.bgmGain || !this.sfxGain) return;
        const now = this.ctx.currentTime;
        this.bgmGain.gain.setTargetAtTime(this.effectiveBgmVolume(), now, 0.04);
        const sfxVol = this.settings.sfxMuted ? 0 : Math.min(1, Math.max(0, Number(this.settings.sfxVolume ?? 1.0)));
        this.sfxGain.gain.setTargetAtTime(sfxVol, now, 0.02);
        if (this.ambientGain) {
            this.ambientGain.gain.setTargetAtTime(this.effectiveAmbientVolume(), now, 0.08);
        }
    }

    _getNoiseBuffer(ctx) {
        if (this.noiseBuffer) return this.noiseBuffer;
        const len = Math.max(1, Math.floor(ctx.sampleRate * 2.0));
        const buf = ctx.createBuffer(1, len, ctx.sampleRate);
        const data = buf.getChannelData(0);
        let last = 0;
        for (let i = 0; i < len; i++) {
            const white = Math.random() * 2 - 1;
            last = (last + 0.04 * white) / 1.04;
            data[i] = last * 2.6;
        }
        this.noiseBuffer = buf;
        return buf;
    }

    _stopAmbientNodes() {
        clearTimeout(this.ambientCrackleTimer);
        this.ambientCrackleTimer = null;
        if (this.ambientSource) {
            try {
                this.ambientSource.stop();
                this.ambientSource.disconnect();
            } catch (_) {}
            this.ambientSource = null;
        }
        if (this.ambientFilter) {
            try { this.ambientFilter.disconnect(); } catch (_) {}
            this.ambientFilter = null;
        }
        if (this.ambientSceneGain) {
            try { this.ambientSceneGain.disconnect(); } catch (_) {}
            this.ambientSceneGain = null;
        }
    }

    setAmbientScene(scene = 'none', intensity = 0.5) {
        this.ambientScene = scene;
        this.ambientIntensity = Math.min(1, Math.max(0, Number(intensity || 0)));

        if (scene === 'none' || this.ambientIntensity <= 0.01) {
            this._stopAmbientNodes();
            return;
        }
        if (!this.unlocked) return;
        const ctx = this.ensureContext();
        if (!ctx || !this.ambientGain) return;

        if (!this.ambientSource) {
            const src = ctx.createBufferSource();
            src.buffer = this._getNoiseBuffer(ctx);
            src.loop = true;

            const filter = ctx.createBiquadFilter();
            const sceneGain = ctx.createGain();
            sceneGain.gain.value = 0.001;

            src.connect(filter);
            filter.connect(sceneGain);
            sceneGain.connect(this.ambientGain);
            src.start(0);

            this.ambientSource = src;
            this.ambientFilter = filter;
            this.ambientSceneGain = sceneGain;
        }

        const now = ctx.currentTime;
        if (scene === 'oven') {
            this.ambientFilter.type = 'lowpass';
            this.ambientFilter.frequency.setTargetAtTime(280 + this.ambientIntensity * 220, now, 0.12);
            this.ambientFilter.Q.setTargetAtTime(0.8, now, 0.1);
            this.ambientSceneGain.gain.setTargetAtTime(0.32 + this.ambientIntensity * 0.42, now, 0.15);
            this._scheduleOvenCrackle();
        } else {
            clearTimeout(this.ambientCrackleTimer);
            this.ambientCrackleTimer = null;
            this.ambientFilter.type = 'bandpass';
            this.ambientFilter.frequency.setTargetAtTime(480 + this.ambientIntensity * 140, now, 0.18);
            this.ambientFilter.Q.setTargetAtTime(1.4, now, 0.12);
            this.ambientSceneGain.gain.setTargetAtTime(0.14 + this.ambientIntensity * 0.28, now, 0.2);
        }
    }

    _scheduleOvenCrackle() {
        if (this.ambientCrackleTimer || this.ambientScene !== 'oven') return;
        const gap = Math.round(360 + Math.random() * 680 * (1.25 - this.ambientIntensity * 0.6));
        this.ambientCrackleTimer = setTimeout(() => {
            this.ambientCrackleTimer = null;
            if (this.ambientScene !== 'oven') return;
            this._emitCrackleTick(0.4 + this.ambientIntensity * 0.45);
            this._scheduleOvenCrackle();
        }, gap);
    }

    _emitCrackleTick(strength = 0.6) {
        if (this.settings.sfxMuted || this.appPaused || !this.ctx || !this.ambientGain) return;
        const vol = this.effectiveAmbientVolume();
        if (vol <= 0.005) return;
        const ctx = this.ctx;
        const now = ctx.currentTime;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(1200 + Math.random() * 1400, now);
        osc.frequency.exponentialRampToValueAtTime(280, now + 0.028);
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(0.16 * strength, now + 0.003);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.032);
        osc.connect(g);
        g.connect(this.ambientGain);
        osc.start(now);
        osc.stop(now + 0.035);
        osc.onended = () => {
            try { osc.disconnect(); g.disconnect(); } catch (_) {}
        };
    }

    pulseOvenCrackle() {
        for (let i = 0; i < 4; i++) {
            setTimeout(() => this._emitCrackleTick(1.0), i * 65);
        }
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

    /**
     * Synthesize a crisp, cozy bubble-pop sound directly via Web Audio
     * (used for the fast pizza-flood transition wave).
     */
    playBubblePop(pitchScale = 1.0, volumeScale = 0.65) {
        if (this.settings.sfxMuted || this.settings.sfxVolume <= 0.01 || this.appPaused) return;
        const ctx = this.ensureContext();
        if (!ctx) return;
        if (ctx.state === 'suspended') {
            ctx.resume().catch(() => {});
        }

        const now = ctx.currentTime;
        const clampedPitch = Math.min(2.2, Math.max(0.5, Number(pitchScale) || 1));
        const clampedVol = Math.min(1, Math.max(0, Number(volumeScale) || 0.65));

        const osc = ctx.createOscillator();
        const overtone = ctx.createOscillator();
        const gain = ctx.createGain();
        const overtoneGain = ctx.createGain();

        osc.type = 'sine';
        osc.frequency.setValueAtTime(240 * clampedPitch, now);
        osc.frequency.exponentialRampToValueAtTime(700 * clampedPitch, now + 0.064);

        overtone.type = 'triangle';
        overtone.frequency.setValueAtTime(480 * clampedPitch, now);
        overtone.frequency.exponentialRampToValueAtTime(1180 * clampedPitch, now + 0.052);

        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(0.24 * clampedVol, now + 0.007);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.078);

        overtoneGain.gain.setValueAtTime(0.0001, now);
        overtoneGain.gain.linearRampToValueAtTime(0.065 * clampedVol, now + 0.006);
        overtoneGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.056);

        osc.connect(gain);
        overtone.connect(overtoneGain);
        overtoneGain.connect(gain);
        gain.connect(this.sfxGain);

        osc.start(now);
        overtone.start(now);
        osc.stop(now + 0.085);
        overtone.stop(now + 0.062);

        osc.onended = () => {
            try {
                osc.disconnect();
                overtone.disconnect();
                overtoneGain.disconnect();
                gain.disconnect();
            } catch (_) {}
        };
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