<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Concerns\ResolvesPlayerProfile;
use App\Http\Controllers\Controller;
use App\Mail\RegistrationOtpMail;
use App\Models\EmailVerificationOtp;
use App\Models\User;
use App\Models\UserAccount;
use App\Services\SaveSlotService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;

class AuthController extends Controller
{
    use ResolvesPlayerProfile;

    private const int OTP_EXPIRY_MINUTES = 10;

    private const int MAX_OTP_ATTEMPTS = 5;

    private const int STAGE2_EXPIRY_MINUTES = 20;

    public function sendRegistrationOtp(Request $request): JsonResponse
    {
        $request->merge([
            'email' => strtolower(trim((string) $request->input('email', ''))),
        ]);

        $validated = $request->validate([
            'email' => ['required', 'string', 'email:rfc', 'max:191', 'unique:users,email'],
        ], [
            'email.unique' => 'An account with this email already exists. Please sign in instead.',
        ]);

        $email = $validated['email'];
        $otpCode = str_pad((string) random_int(0, 999999), 6, '0', STR_PAD_LEFT);

        EmailVerificationOtp::where('email', $email)
            ->whereNull('consumed_at')
            ->delete();

        $record = EmailVerificationOtp::create([
            'email' => $email,
            'otp_hash' => Hash::make($otpCode),
            'attempts' => 0,
            'expires_at' => now()->addMinutes(self::OTP_EXPIRY_MINUTES),
        ]);

        try {
            Mail::to($email)->send(new RegistrationOtpMail($otpCode, self::OTP_EXPIRY_MINUTES));
        } catch (\Throwable $e) {
            $record->delete();
            report($e);

            return response()->json([
                'message' => 'Could not send verification email right now. Please try again in a moment.',
            ], 500);
        }

        return response()->json([
            'success' => true,
            'email' => $email,
            'message' => 'A 6-digit verification code has been sent to your email.',
            'expiresInSeconds' => self::OTP_EXPIRY_MINUTES * 60,
            'resendCooldownSeconds' => 45,
        ]);
    }

    public function verifyRegistrationOtp(Request $request): JsonResponse
    {
        $request->merge([
            'email' => strtolower(trim((string) $request->input('email', ''))),
            'otp' => preg_replace('/\D+/', '', (string) $request->input('otp', '')),
        ]);

        $validated = $request->validate([
            'email' => ['required', 'string', 'email:rfc', 'max:191'],
            'otp' => ['required', 'digits:6'],
        ], [
            'otp.digits' => 'Please enter the exact 6-digit verification code from your email.',
        ]);

        $record = EmailVerificationOtp::where('email', $validated['email'])
            ->whereNull('consumed_at')
            ->latest('id')
            ->first();

        if ($record === null) {
            return response()->json([
                'message' => 'No active verification code found for this email. Please request a new code.',
            ], 422);
        }

        if ($record->expires_at->isPast()) {
            return response()->json([
                'message' => 'Your verification code has expired. Please request a new code.',
            ], 422);
        }

        if ($record->attempts >= self::MAX_OTP_ATTEMPTS) {
            return response()->json([
                'message' => 'Too many incorrect attempts. Please request a new verification code.',
            ], 422);
        }

        if (! Hash::check($validated['otp'], $record->otp_hash)) {
            $record->increment('attempts');
            $remaining = max(0, self::MAX_OTP_ATTEMPTS - (int) $record->attempts);

            return response()->json([
                'message' => $remaining > 0
                    ? "Incorrect verification code. {$remaining} attempt(s) remaining."
                    : 'Too many incorrect attempts. Please request a new verification code.',
            ], 422);
        }

        $verificationToken = Str::random(64);
        $record->update([
            'verification_token' => $verificationToken,
            'verified_at' => now(),
            'expires_at' => now()->addMinutes(self::STAGE2_EXPIRY_MINUTES),
        ]);

        return response()->json([
            'success' => true,
            'verified' => true,
            'email' => $validated['email'],
            'verificationToken' => $verificationToken,
            'message' => 'Email verified! Choose your username and password to continue.',
        ]);
    }

    public function completeRegistration(Request $request, SaveSlotService $saveSlotService): JsonResponse
    {
        $request->merge([
            'email' => strtolower(trim((string) $request->input('email', ''))),
            'username' => trim((string) $request->input('username', '')),
        ]);

        $validated = $request->validate([
            'email' => ['required', 'string', 'email:rfc', 'max:191', 'unique:users,email'],
            'verificationToken' => ['required', 'string', 'size:64'],
            'username' => ['required', 'string', 'min:3', 'max:32', 'regex:/^[A-Za-z0-9_.-]+$/', 'unique:user_accounts,username'],
            'password' => [
                'required',
                'string',
                'min:8',
                'max:120',
                'confirmed',
                'regex:/[A-Z]/',
                'regex:/[0-9]/',
                'regex:/[^A-Za-z0-9]/',
            ],
        ], [
            'email.unique' => 'This email is already registered. Please sign in instead.',
            'username.regex' => 'Username may only contain letters, numbers, underscores, hyphens, and dots.',
            'username.unique' => 'That username is already taken. Please choose another.',
            'password.min' => 'Password must be at least 8 characters long.',
            'password.confirmed' => 'Password and Confirm Password do not match.',
            'password.regex' => 'Password must include at least 1 uppercase letter, 1 number, and 1 special character.',
        ]);

        $otpRecord = EmailVerificationOtp::where('email', $validated['email'])
            ->where('verification_token', $validated['verificationToken'])
            ->whereNotNull('verified_at')
            ->whereNull('consumed_at')
            ->first();

        if ($otpRecord === null || $otpRecord->expires_at->isPast()) {
            return response()->json([
                'message' => 'Your email verification session expired. Please verify your email again.',
            ], 422);
        }

        $user = DB::transaction(function () use ($validated, $otpRecord): User {
            $lockedOtp = EmailVerificationOtp::where('id', $otpRecord->id)
                ->lockForUpdate()
                ->first();

            if ($lockedOtp === null || $lockedOtp->consumed_at !== null) {
                abort(422, 'Verification code has already been used.');
            }

            $lockedOtp->update(['consumed_at' => now()]);

            $createdUser = User::create([
                'name' => $validated['username'],
                'email' => $validated['email'],
                'email_verified_at' => now(),
                'password' => Hash::make($validated['password']),
            ]);

            UserAccount::create([
                'user_id' => $createdUser->id,
                'username' => $validated['username'],
                'email_verified_at' => now(),
                'last_login_at' => now(),
            ]);

            return $createdUser;
        });

        Auth::login($user, true);
        $request->session()->regenerate();

        $profile = $saveSlotService->resolveOrCreateProfile(null, $user);
        $payload = $saveSlotService->buildBootstrapPayload($profile, true);
        $payload['authenticated'] = true;
        $payload['csrfToken'] = csrf_token();

        return $this->jsonWithDeviceCookie($payload, $profile, 201);
    }

    public function login(Request $request, SaveSlotService $saveSlotService): JsonResponse
    {
        $validated = $request->validate([
            'login' => ['required', 'string', 'max:191'],
            'password' => ['required', 'string', 'max:120'],
            'remember' => ['sometimes', 'boolean'],
        ]);

        $identifier = trim($validated['login']);
        $lowerIdentifier = strtolower($identifier);

        $user = null;
        if (str_contains($identifier, '@')) {
            $user = User::with('account')->whereRaw('LOWER(email) = ?', [$lowerIdentifier])->first();
        } else {
            $account = UserAccount::with('user')->whereRaw('LOWER(username) = ?', [$lowerIdentifier])->first();
            $user = $account?->user;

            if ($user === null) {
                $user = User::with('account')->whereRaw('LOWER(name) = ?', [$lowerIdentifier])->first();
            }
        }

        if ($user === null || ! Hash::check($validated['password'], $user->password)) {
            return response()->json([
                'message' => 'Invalid username/email or password.',
            ], 422);
        }

        $this->ensureUserAccountExists($user);

        Auth::login($user, (bool) ($validated['remember'] ?? true));
        $request->session()->regenerate();

        $profile = $saveSlotService->resolveOrCreateProfile(null, $user);
        $payload = $saveSlotService->buildBootstrapPayload($profile, true);
        $payload['authenticated'] = true;
        $payload['csrfToken'] = csrf_token();

        return $this->jsonWithDeviceCookie($payload, $profile);
    }

    public function logout(Request $request): JsonResponse
    {
        Auth::logout();
        $request->session()->invalidate();
        $request->session()->regenerateToken();

        return response()
            ->json([
                'success' => true,
                'authenticated' => false,
                'csrfToken' => csrf_token(),
            ])
            ->withoutCookie('cozy_device_token');
    }

    private function ensureUserAccountExists(User $user): void
    {
        if ($user->account !== null) {
            $user->account->update(['last_login_at' => now()]);

            return;
        }

        $base = preg_replace('/[^A-Za-z0-9_.-]/', '', (string) $user->name);
        if (strlen($base) < 3) {
            $base = 'chef'.$user->id;
        }
        $base = substr($base, 0, 24);
        $candidate = $base;
        $suffix = 1;
        while (UserAccount::where('username', $candidate)->exists()) {
            $candidate = substr($base, 0, 24).$suffix;
            $suffix++;
        }

        UserAccount::create([
            'user_id' => $user->id,
            'username' => $candidate,
            'email_verified_at' => $user->email_verified_at,
            'last_login_at' => now(),
        ]);
    }
}