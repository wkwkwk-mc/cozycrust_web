import { revealDialogue, stopDialogue, typeDialogue } from '../ui/dialogue.js';
import { CozyApi } from '../api.js';
import { AUDIO_PATHS, CozyAudio } from '../audio.js';
import { escapeHtml, personalizeText, speakerNameFor } from '../assets.js';
import { CozyModal } from '../ui/modal.js';
import { CozyNotice } from '../ui/toast.js';
import {
    applyServerPayload,
    persistLocalProgress,
    catalogChapterForDay,
    catalogCharacter,
    getState,
} from '../store.js';

let _beat = null;
let _lines = [];
let _lineIdx = 0;
let _activeGuestId = 'nonno_bruno';
let _guestExp = 'neutral';
let _ownerExp = 'neutral';
let _replyOverrideText = null;
let _replyOverrideExp = null;
let _saving = false;
let _pendingChoiceSync = null;
let _pendingUnlocks = [];
let _onStageSync = null;
let _onComplete = null;
let _active = false;

export function isCutsceneActive() {
    return _active;
}

export function playCutscene(beat, { onStageSync, onComplete }) {
    _teardown();
    _beat = beat;
    _lines = Array.isArray(beat?.lines) ? beat.lines : [];
    _lineIdx = 0;
    _replyOverrideText = null;
    _replyOverrideExp = null;
    _saving = false;
    _pendingChoiceSync = null;
    _pendingUnlocks = [];
    _onStageSync = onStageSync;
    _onComplete = onComplete;
    _active = true;

    _activeGuestId = 'nonno_bruno';
    _guestExp = 'neutral';
    _ownerExp = 'neutral';

    for (const l of _lines) {
        if (l.speakerId && l.speakerId !== 'owner') {
            _activeGuestId = l.speakerId;
            _guestExp = l.expression || 'neutral';
            break;
        }
    }
    if (beat?.featuredOrder?.characterId && _activeGuestId === 'nonno_bruno') {
        _activeGuestId = beat.featuredOrder.characterId;
    }

    CozyAudio.playBgm(AUDIO_PATHS.bgmStory);

    document.getElementById('floor-grade-bar-wrap')?.classList.add('hidden');
    const card = document.getElementById('floor-dialogue-card');
    card?.classList.remove('hidden');
    card?.addEventListener('click', _onCardClick);

    if (_lines.length === 0) {
        _finishBeat();
        return;
    }

    _renderCurrentLine(true);
}

export function stopCutscene() {
    _teardown();
}

function _onCardClick(e) {
    if (!_active || _saving) return;
    if (e.target.closest('button')) return;

    if (revealDialogue()) return;

    const line = _lines[_lineIdx];
    const hasChoices = Array.isArray(line?.choices) && line.choices.length > 0;
    if (hasChoices && _replyOverrideText === null) {
        return;
    }

    if (_replyOverrideText !== null) {
        _replyOverrideText = null;
        _replyOverrideExp = null;
    }

    if (_lineIdx + 1 < _lines.length) {
        _lineIdx++;
        _renderCurrentLine(true);
    } else {
        _finishBeat();
    }
}

function _renderCurrentLine(bounce) {
    const line = _lines[_lineIdx];
    if (!line) {
        _finishBeat();
        return;
    }

    const state = getState();
    const showingReply = _replyOverrideText !== null;
    const isOwnerSpeaking = line.speakerId === 'owner' && !showingReply;

    if (!showingReply) {
        if (line.speakerId === 'owner') {
            _ownerExp = line.expression || 'neutral';
        } else {
            _activeGuestId = line.speakerId || _activeGuestId;
            _guestExp = line.expression || 'neutral';
        }
    } else {
        _guestExp = _replyOverrideExp || 'happy';
    }

    const guestProfile = catalogCharacter(_activeGuestId);
    const rawSpeaker = showingReply
        ? guestProfile.name
        : (line.speakerName || (isOwnerSpeaking ? 'You' : guestProfile.name));
    const displaySpeaker = speakerNameFor(rawSpeaker, state);
    const roleText = isOwnerSpeaking
        ? `${state.displayPizzeriaName || 'Cozy Crust'} Owner`
        : (guestProfile.role || 'Maple Street Regular');

    const rawText = showingReply ? _replyOverrideText : (line.text || '');
    const fullText = personalizeText(rawText, state);

    _setText('floor-speaker-badge', displaySpeaker);
    _setText('floor-speaker-role', roleText);

    const bubble = document.getElementById('floor-bubble');
    if (bubble) bubble.dataset.speaker = isOwnerSpeaking ? 'owner' : 'visitor';
    const badge = document.getElementById('floor-speaker-badge');
    if (badge) {
        badge.className = `px-2.5 py-0.5 rounded-lg border border-[#3A2E34] text-xs font-black shrink-0 ${
            isOwnerSpeaking ? 'bg-[#81B29A] text-white' : 'bg-[#E07A5F] text-white'
        }`;
    }

    const choices = !showingReply && Array.isArray(line.choices) ? line.choices : [];
    const actionsEl = document.getElementById('floor-dialogue-actions');
    if (actionsEl) {
        actionsEl.innerHTML = '';
        if (choices.length > 0) {
            _setText('floor-dialogue-hint', 'Choose a reply:');
            actionsEl.innerHTML = choices.map((c, idx) => {
                const label = personalizeText(c.label || '', state);
                return `<button type="button" data-story-choice="${idx}"
                    class="cozy-btn cozy-btn-butter px-4 py-2 text-xs sm:text-sm text-left">${escapeHtml(label)}</button>`;
            }).join('');

            actionsEl.querySelectorAll('[data-story-choice]').forEach((btn) => {
                btn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    const idx = Number(btn.dataset.storyChoice);
                    _onSelectChoice(choices[idx], line);
                });
            });
        } else {
            _setText('floor-dialogue-hint', _lineIdx + 1 >= _lines.length ? 'Tap to finish' : 'Tap to continue');
        }
    }

    const now = performance.now();
    _onStageSync?.({
        customer: {
            id: _activeGuestId,
            expression: _guestExp,
            talking: !isOwnerSpeaking,
            bounceAt: bounce && !isOwnerSpeaking ? now : 0,
        },
        owner: {
            expression: _ownerExp,
            talking: isOwnerSpeaking,
            bounceAt: bounce && isOwnerSpeaking ? now : 0,
        },
    });

    const pitch = isOwnerSpeaking ? 'high' : (guestProfile.voicePitch || 'mid');
    typeDialogue(fullText, pitch, () => {
        _onStageSync?.({
            customer: { id: _activeGuestId, expression: _guestExp, talking: false, bounceAt: 0 },
            owner: { expression: _ownerExp, talking: false, bounceAt: 0 },
        });
    });
}

function _onSelectChoice(choice, line) {
    if (_saving || !choice || _replyOverrideText !== null) return;
    CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);

    const actionsEl = document.getElementById('floor-dialogue-actions');
    actionsEl?.querySelectorAll('button').forEach((b) => { b.disabled = true; });

    const state = getState();
    const chapter = catalogChapterForDay(Number(state.storyDay || 1));
    const chNum = chapter?.chapterNumber || Number(state.currentChapter || 1);
    const targetGuest = line.speakerId === 'owner' ? _activeGuestId : line.speakerId;

    const choices = Array.isArray(line.choices) ? line.choices : [];
    const bestPts = choices.reduce((m, c) => Math.max(m, Number(c.masteryPoints || 0)), 0);
    const isBest = Number(choice.masteryPoints || 0) >= bestPts;
    const awardedPts = isBest ? 30 : Number(choice.masteryPoints || 0);

    CozyNotice.show(
        isBest ? 'Great Answer!' : 'Good Answer',
        isBest
            ? `+30/30 Story Points & +${choice.affinityDelta || 0} Friendship!`
            : `+${awardedPts}/30 Story Points. You can replay this scene anytime in Goals.`,
        isBest ? 'success' : 'info'
    );

    _replyOverrideText = choice.replyText || 'Thanks!';
    _replyOverrideExp = choice.reactionExpression || 'happy';
    _renderCurrentLine(true);

    const prevSync = _pendingChoiceSync || Promise.resolve();
    _pendingChoiceSync = prevSync.then(() =>
        CozyApi.recordStoryChoice({
            chapterNumber: chNum,
            choicePoints: awardedPts,
            beatId: _beat?.id,
            characterId: targetGuest,
            affinityDelta: Number(choice.affinityDelta || 0),
        })
            .then((res) => {
                applyServerPayload(res);
                if (res.unlocks?.length) {
                    _pendingUnlocks.push(...res.unlocks);
                }
            })
            .catch((err) => {
                CozyNotice.show('Could not save choice', err.message, 'warning');
            })
    );
}

async function _finishBeat() {
    if (_saving) return;
    _saving = true;
    const beatId = _beat?.id;
    const completeCb = _onComplete;
    const syncPromise = _pendingChoiceSync;

    try {
        if (syncPromise) {
            await syncPromise;
        }
        if (beatId) {
            const res = await CozyApi.completeStoryBeat(beatId);
            if (res?._offlineQueued) {
                const state = getState();
                state.completedStoryBeats = [...new Set([...(state.completedStoryBeats || []), beatId])];
                persistLocalProgress();
            }
            applyServerPayload(res);
        }
        const unlocks = [..._pendingUnlocks];
        _pendingUnlocks = [];
        if (unlocks.length > 0) {
            await CozyModal.showRewardSequence(unlocks, []);
        }
    } catch (err) {
        CozyNotice.show('Could not save story progress', err.message, 'warning');
    } finally {
        _teardown();
        completeCb?.();
    }
}

function _teardown() {
    _active = false;
    _saving = false;
    stopDialogue();
    _beat = null;
    _lines = [];
    _lineIdx = 0;
    _replyOverrideText = null;
    _replyOverrideExp = null;
    _pendingChoiceSync = null;
    _pendingUnlocks = [];
    _onStageSync = null;
    _onComplete = null;
    document.getElementById('floor-dialogue-card')?.removeEventListener('click', _onCardClick);
}

function _setText(id, val) {
    const el = document.getElementById(id);
    if (el) el.textContent = String(val ?? '');
}