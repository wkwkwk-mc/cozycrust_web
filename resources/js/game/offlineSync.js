const QUEUE_KEY = 'cozycrust_offline_queue_v1';
const SNAPSHOT_KEY = 'cozycrust_local_snapshot_v1';

let _queue = [];
let _flushing = false;
let _flushPromise = null;
let _senderFn = null;
let _onSyncedFn = null;
let _onStatusChangeFn = null;
let _currentScope = 'guest';
let _listenersBound = false;

function _loadStorage(key, fallback) {
    try {
        const raw = window.localStorage.getItem(key);
        if (!raw) return fallback;
        const parsed = JSON.parse(raw);
        return parsed ?? fallback;
    } catch (_) {
        return fallback;
    }
}

function _saveStorage(key, value) {
    try {
        window.localStorage.setItem(key, JSON.stringify(value));
    } catch (_) {}
}

function _loadQueue() {
    const data = _loadStorage(QUEUE_KEY, []);
    return Array.isArray(data) ? data : [];
}

function _persistQueue() {
    _saveStorage(QUEUE_KEY, _queue);
    _emitStatus();
}

function _emitStatus() {
    _onStatusChangeFn?.({
        online: navigator.onLine !== false,
        pendingCount: _queue.filter((q) => q.scope === _currentScope).length,
        syncing: _flushing,
    });
}

export function initOfflineSync({ sender, onSynced, onStatusChange }) {
    _senderFn = sender;
    _onSyncedFn = onSynced;
    _onStatusChangeFn = onStatusChange;
    _queue = _loadQueue();

    if (!_listenersBound) {
        _listenersBound = true;
        window.addEventListener('online', () => {
            _emitStatus();
            flushOfflineQueue();
        });
        window.addEventListener('offline', () => {
            _emitStatus();
        });

        setInterval(() => {
            if (navigator.onLine !== false && hasPendingSync() && !_flushing) {
                flushOfflineQueue();
            }
        }, 8000);
    }
}

export function setSyncScope(userId, slotNumber) {
    _currentScope = `${userId || 'guest'}:slot${slotNumber || 1}`;
    _emitStatus();
}

export function getSyncScope() {
    return _currentScope;
}

export function hasPendingSync(scope = _currentScope) {
    return _queue.some((item) => item.scope === scope);
}

export function pendingSyncCount(scope = _currentScope) {
    return _queue.filter((item) => item.scope === scope).length;
}

export function enqueueOfflineAction(method, url, body) {
    const entry = {
        id: `op_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        scope: _currentScope,
        method,
        url,
        body,
        createdAt: Date.now(),
    };
    _queue.push(entry);
    _persistQueue();
    return entry;
}

export function saveLocalSnapshot(state, settings = null) {
    if (!state || typeof state !== 'object') return;
    const all = _loadStorage(SNAPSHOT_KEY, {});
    all[_currentScope] = {
        state,
        settings,
        updatedAt: Date.now(),
    };
    _saveStorage(SNAPSHOT_KEY, all);
}

export function loadLocalSnapshot(scope = _currentScope) {
    const all = _loadStorage(SNAPSHOT_KEY, {});
    return all[scope] || null;
}

export function clearLocalSnapshot(scope = _currentScope) {
    const all = _loadStorage(SNAPSHOT_KEY, {});
    if (scope in all) {
        delete all[scope];
        _saveStorage(SNAPSHOT_KEY, all);
    }
}

export function isNetworkError(err) {
    if (!err) return false;
    if (navigator.onLine === false) return true;
    if (err.isNetworkError) return true;
    if (err.name === 'TypeError') return true;
    const status = Number(err.status || 0);
    return status === 0 || status === 502 || status === 503 || status === 504;
}

export async function flushOfflineQueue() {
    if (_flushing) return _flushPromise;
    if (!_senderFn || navigator.onLine === false) return false;

    const myItems = _queue.filter((item) => item.scope === _currentScope);
    if (myItems.length === 0) return true;

    _flushing = true;
    _emitStatus();

    _flushPromise = (async () => {
        let lastServerPayload = null;
        let syncedAny = false;

        try {
            while (true) {
                const idx = _queue.findIndex((item) => item.scope === _currentScope);
                if (idx === -1) break;
                const item = _queue[idx];

                try {
                    const res = await _senderFn(item.method, item.url, item.body);
                    _queue.splice(idx, 1);
                    _persistQueue();
                    lastServerPayload = res;
                    syncedAny = true;
                } catch (err) {
                    if (isNetworkError(err)) {
                        return false;
                    }
                    // Validation / duplicate (e.g., already claimed or already completed day) -> drop stale op
                    if (err.status === 422 || err.status === 409) {
                        _queue.splice(idx, 1);
                        _persistQueue();
                        continue;
                    }
                    return false;
                }
            }

            if (syncedAny && !hasPendingSync()) {
                clearLocalSnapshot();
                _onSyncedFn?.(lastServerPayload);
            }
            return true;
        } finally {
            _flushing = false;
            _flushPromise = null;
            _emitStatus();
        }
    })();

    return _flushPromise;
}