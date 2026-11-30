import { CozyApi } from '../api.js';
import { CozyNotice } from '../ui/toast.js';

let _onAuthenticated = null;
let _verifiedEmail = '';
let _verificationToken = '';
let _resendCountdown = 0;
let _resendTimer = null;

const $ = (id) => document.getElementById(id);

export function initAuthGate({ onAuthenticated }) {
    _onAuthenticated = onAuthenticated;

    $('btn-auth-tab-login')?.addEventListener('click', () => _switchTab('login'));
    $('btn-auth-tab-register')?.addEventListener('click', () => _switchTab('register'));
    $('btn-auth-goto-register')?.addEventListener('click', () => _switchTab('register'));
    $('btn-auth-goto-login')?.addEventListener('click', () => _switchTab('login'));

    document.querySelectorAll('[data-toggle-pass]').forEach((btn) => {
        btn.addEventListener('click', () => {
            const input = $(btn.dataset.togglePass);
            if (!input) return;
            const reveal = input.type === 'password';
            input.type = reveal ? 'text' : 'password';
            btn.textContent = reveal ? 'Hide' : 'Show';
        });
    });

    $('auth-form-login')?.addEventListener('submit', _onLoginSubmit);
    $('auth-form-send-otp')?.addEventListener('submit', _onSendOtpSubmit);
    $('auth-form-verify-otp')?.addEventListener('submit', _onVerifyOtpSubmit);
    $('btn-auth-resend-otp')?.addEventListener('click', _onResendOtp);
    $('btn-auth-change-email')?.addEventListener('click', _resetToEmailStep);
    $('auth-register-stage-2')?.addEventListener('submit', _onCompleteRegisterSubmit);

    $('auth-reg-otp')?.addEventListener('input', (e) => {
        e.target.value = e.target.value.replace(/\D+/g, '').slice(0, 6);
    });

    $('auth-reg-password')?.addEventListener('input', _syncPasswordChecklist);
    $('auth-reg-password-confirm')?.addEventListener('input', _syncPasswordChecklist);
}

export function enterAuthGate() {
    _clearTimers();
    _verifiedEmail = '';
    _verificationToken = '';
    _resetForms();
    _switchTab('login');
}

function _switchTab(mode) {
    const isLogin = mode === 'login';
    $('auth-form-login')?.classList.toggle('hidden', !isLogin);
    $('auth-register-wrap')?.classList.toggle('hidden', isLogin);

    const loginTab = $('btn-auth-tab-login');
    const regTab = $('btn-auth-tab-register');
    if (loginTab) {
        loginTab.className = `cozy-btn ${isLogin ? 'cozy-btn-terracotta' : 'cozy-btn-cream'} px-3 py-1 text-xs`;
    }
    if (regTab) {
        regTab.className = `cozy-btn ${!isLogin ? 'cozy-btn-terracotta' : 'cozy-btn-cream'} px-3 py-1 text-xs`;
    }
    _clearMessages();
}

function _resetForms() {
    $('auth-form-login')?.reset();
    $('auth-form-send-otp')?.reset();
    $('auth-form-verify-otp')?.reset();
    $('auth-register-stage-2')?.reset();
    _resetToEmailStep();
    _syncPasswordChecklist();
}

function _resetToEmailStep() {
    _clearTimers();
    _verifiedEmail = '';
    _verificationToken = '';

    const emailInput = $('auth-reg-email');
    if (emailInput) emailInput.readOnly = false;

    $('auth-register-stage-1')?.classList.remove('hidden');
    $('auth-register-stage-2')?.classList.add('hidden');
    $('auth-form-verify-otp')?.classList.add('hidden');
    $('btn-auth-send-otp')?.classList.remove('hidden');
    _setStepPills(1);
    _clearMessages();
}

function _setStepPills(step) {
    const p1 = $('auth-step-pill-1');
    const p2 = $('auth-step-pill-2');
    if (p1) {
        p1.className = step === 1
            ? 'px-2.5 py-0.5 rounded-full border-2 border-[#3A2E34] bg-[#E07A5F] text-white'
            : 'px-2.5 py-0.5 rounded-full border-2 border-[#3A2E34] bg-[#81B29A] text-white';
    }
    if (p2) {
        p2.className = step === 2
            ? 'px-2.5 py-0.5 rounded-full border-2 border-[#3A2E34] bg-[#E07A5F] text-white'
            : 'px-2.5 py-0.5 rounded-full border-2 border-[#3A2E34] bg-[#F0E4D2] text-[#4B4756]';
    }
}

function _clearMessages() {
    ['auth-login-error', 'auth-reg1-error', 'auth-reg1-info', 'auth-reg2-error'].forEach((id) => {
        const el = $(id);
        if (el) {
            el.textContent = '';
            el.classList.add('hidden');
        }
    });
}

function _showBox(id, msg) {
    const el = $(id);
    if (!el) return;
    el.textContent = msg;
    el.classList.toggle('hidden', !msg);
}

async function _onLoginSubmit(e) {
    e.preventDefault();
    _clearMessages();

    const identifier = ($('auth-login-identifier')?.value || '').trim();
    const password = $('auth-login-password')?.value || '';
    const remember = Boolean($('auth-login-remember')?.checked);

    if (!identifier || !password) {
        _showBox('auth-login-error', 'Please enter both your username/email and password.');
        return;
    }

    const btn = $('btn-auth-login-submit');
    if (btn) btn.disabled = true;

    try {
        const payload = await CozyApi.loginAccount(identifier, password, remember);
        CozyNotice.show('Welcome Back!', 'Loading your pizzeria assets...', 'success');
        _onAuthenticated?.(payload);
    } catch (err) {
        _showBox('auth-login-error', err.message);
    } finally {
        if (btn) btn.disabled = false;
    }
}

async function _onSendOtpSubmit(e) {
    e.preventDefault();
    _clearMessages();

    const emailInput = $('auth-reg-email');
    const email = (emailInput?.value || '').trim().toLowerCase();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        _showBox('auth-reg1-error', 'Please enter a valid email address.');
        return;
    }

    const btn = $('btn-auth-send-otp');
    if (btn) btn.disabled = true;

    try {
        const res = await CozyApi.sendRegistrationOtp(email);
        _verifiedEmail = res.email || email;
        if (emailInput) emailInput.readOnly = true;
        btn?.classList.add('hidden');
        $('auth-form-verify-otp')?.classList.remove('hidden');
        const infoLbl = $('auth-otp-sent-info');
        if (infoLbl) infoLbl.textContent = `Code sent to ${_verifiedEmail}`;
        _showBox('auth-reg1-info', res.message || 'Verification code sent to your email.');
        _startResendCooldown(Number(res.resendCooldownSeconds || 45));
        $('auth-reg-otp')?.focus();
    } catch (err) {
        _showBox('auth-reg1-error', err.message);
    } finally {
        if (btn) btn.disabled = false;
    }
}

async function _onResendOtp() {
    if (_resendCountdown > 0 || !_verifiedEmail) return;
    _clearMessages();

    const btn = $('btn-auth-resend-otp');
    if (btn) btn.disabled = true;

    try {
        const res = await CozyApi.sendRegistrationOtp(_verifiedEmail);
        _showBox('auth-reg1-info', 'A fresh 6-digit verification code has been sent.');
        _startResendCooldown(Number(res.resendCooldownSeconds || 45));
    } catch (err) {
        _showBox('auth-reg1-error', err.message);
        if (btn) btn.disabled = false;
    }
}

async function _onVerifyOtpSubmit(e) {
    e.preventDefault();
    _clearMessages();

    const otp = ($('auth-reg-otp')?.value || '').replace(/\D+/g, '');
    if (otp.length !== 6) {
        _showBox('auth-reg1-error', 'Please enter all 6 digits from your verification email.');
        return;
    }

    const btn = $('btn-auth-verify-otp');
    if (btn) btn.disabled = true;

    try {
        const res = await CozyApi.verifyRegistrationOtp(_verifiedEmail, otp);
        _verificationToken = res.verificationToken || '';
        _clearTimers();

        $('auth-register-stage-1')?.classList.add('hidden');
        $('auth-register-stage-2')?.classList.remove('hidden');
        const verifiedLbl = $('auth-reg-verified-email');
        if (verifiedLbl) verifiedLbl.textContent = _verifiedEmail;
        _setStepPills(2);
        _syncPasswordChecklist();
        $('auth-reg-username')?.focus();
    } catch (err) {
        _showBox('auth-reg1-error', err.message);
    } finally {
        if (btn) btn.disabled = false;
    }
}

function _evaluatePassword(pw, confirm) {
    return {
        length: pw.length >= 8,
        upper: /[A-Z]/.test(pw),
        number: /[0-9]/.test(pw),
        special: /[^A-Za-z0-9]/.test(pw),
        match: pw.length > 0 && pw === confirm,
    };
}

function _syncPasswordChecklist() {
    const pw = $('auth-reg-password')?.value || '';
    const confirm = $('auth-reg-password-confirm')?.value || '';
    const rules = _evaluatePassword(pw, confirm);

    const map = [
        ['pw-rule-length', rules.length],
        ['pw-rule-upper', rules.upper],
        ['pw-rule-number', rules.number],
        ['pw-rule-special', rules.special],
        ['pw-rule-match', rules.match],
    ];
    map.forEach(([id, ok]) => {
        const el = $(id);
        if (el) el.dataset.valid = String(ok);
    });
}

async function _onCompleteRegisterSubmit(e) {
    e.preventDefault();
    _clearMessages();

    const username = ($('auth-reg-username')?.value || '').trim();
    const password = $('auth-reg-password')?.value || '';
    const confirm = $('auth-reg-password-confirm')?.value || '';

    if (username.length < 3 || !/^[A-Za-z0-9_.-]+$/.test(username)) {
        _showBox('auth-reg2-error', 'Username must be at least 3 characters (letters, numbers, _, ., - only).');
        return;
    }

    const rules = _evaluatePassword(password, confirm);
    if (!rules.length || !rules.upper || !rules.number || !rules.special) {
        _showBox('auth-reg2-error', 'Password must have at least 8 characters, 1 uppercase letter, 1 number, and 1 special character.');
        return;
    }
    if (!rules.match) {
        _showBox('auth-reg2-error', 'Password and Confirm Password do not match.');
        return;
    }

    const btn = $('btn-auth-complete-register');
    if (btn) btn.disabled = true;

    try {
        const payload = await CozyApi.completeRegistration(
            _verifiedEmail,
            _verificationToken,
            username,
            password,
            confirm
        );
        CozyNotice.show('Account Created!', 'Welcome to Cozy Crust! Preparing your kitchen...', 'success');
        _onAuthenticated?.(payload);
    } catch (err) {
        _showBox('auth-reg2-error', err.message);
    } finally {
        if (btn) btn.disabled = false;
    }
}

function _startResendCooldown(seconds) {
    _clearTimers();
    _resendCountdown = Math.max(0, seconds);
    const btn = $('btn-auth-resend-otp');

    const updateBtn = () => {
        if (!btn) return;
        if (_resendCountdown > 0) {
            btn.disabled = true;
            btn.textContent = `Resend (${_resendCountdown}s)`;
        } else {
            btn.disabled = false;
            btn.textContent = 'Resend Code';
        }
    };

    updateBtn();
    _resendTimer = setInterval(() => {
        _resendCountdown--;
        updateBtn();
        if (_resendCountdown <= 0) {
            _clearTimers();
        }
    }, 1000);
}

function _clearTimers() {
    if (_resendTimer) {
        clearInterval(_resendTimer);
        _resendTimer = null;
    }
}