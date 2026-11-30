<section id="screen-auth" class="cozy-screen hidden absolute inset-0 z-[60] flex items-center justify-center p-3 sm:p-5 overflow-hidden bg-[#FAF4EA]"
         style="background-image: linear-gradient(135deg, rgba(250,244,234,0.88), rgba(240,228,210,0.92)), url('/assets/images/restaurant/storefront_bg.webp'); background-size: cover; background-position: center;">
    <div class="cozy-card auth-shell bg-[#FFFDF8]">
        <div class="auth-brand-panel relative flex flex-col justify-between p-6 border-r-2 border-[#3A2E34] bg-[#F7E9D3]"
             style="background-image: linear-gradient(180deg, rgba(250,244,234,0.72) 0%, rgba(240,228,210,0.94) 100%), url('/assets/images/restaurant/storefront_bg.webp'); background-size: cover; background-position: center;">
            <div class="flex items-center gap-2.5">
                <img src="/assets/images/branding/app_icon.webp" alt="Cozy Crust" class="w-11 h-11 rounded-xl border-2 border-[#3A2E34] bg-[#FFFDF8]">
                <div class="leading-tight">
                    <div class="text-xl font-black tracking-tight text-[#3A2E34]">Cozy Crust</div>
                    <div class="text-[11px] font-extrabold text-[#A76A36]">Maple Street Pizzeria</div>
                </div>
            </div>

            <div class="my-auto py-4 flex flex-col items-center text-center gap-3">
                <img src="/assets/images/characters/main_chef_happy.webp" alt="Chef" class="w-40 h-40 object-contain drop-shadow-sm">
                <div class="space-y-1">
                    <h2 class="text-lg font-black text-[#3A2E34]">Warm Ovens, Cozy Stories</h2>
                    <p class="text-xs font-bold text-[#4B4756] leading-relaxed">
                        Bake handmade pizzas, get to know Maple Street regulars across 45 chapters, and decorate your shop your way.
                    </p>
                </div>
            </div>

            <div class="grid grid-cols-3 gap-1.5 text-center">
                <div class="cozy-card-flat bg-[#FFFDF8]/90 px-2 py-1.5">
                    <div class="text-xs font-black text-[#C0583D]">45</div>
                    <div class="text-[10px] font-extrabold text-[#4B4756]">Chapters</div>
                </div>
                <div class="cozy-card-flat bg-[#FFFDF8]/90 px-2 py-1.5">
                    <div class="text-xs font-black text-[#568971]">3</div>
                    <div class="text-[10px] font-extrabold text-[#4B4756]">Save Slots</div>
                </div>
                <div class="cozy-card-flat bg-[#FFFDF8]/90 px-2 py-1.5">
                    <div class="text-xs font-black text-[#A76A36]">Auto</div>
                    <div class="text-[10px] font-extrabold text-[#4B4756]">Save</div>
                </div>
            </div>
        </div>

        <div class="flex flex-col min-h-0 bg-[#FFFDF8]">
            <header class="cozy-wood-bar px-5 py-3 flex items-center justify-between gap-2 shrink-0">
                <div class="flex items-center gap-2">
                    <img src="/assets/images/ui/icon_pizza.webp" alt="" class="w-5 h-5">
                    <span class="text-sm font-black text-[#3A2E34]">Player Account</span>
                </div>
                <div class="flex items-center gap-1.5">
                    <button id="btn-auth-tab-login" type="button" class="cozy-btn cozy-btn-terracotta px-3 py-1 text-xs">
                        Sign In
                    </button>
                    <button id="btn-auth-tab-register" type="button" class="cozy-btn cozy-btn-cream px-3 py-1 text-xs">
                        Sign Up
                    </button>
                </div>
            </header>

            <div class="flex-1 min-h-0 cozy-scroll p-5">
                <form id="auth-form-login" class="space-y-3.5" novalidate>
                    <div>
                        <h1 class="text-lg font-black text-[#3A2E34]">Welcome Back, Chef</h1>
                        <p class="text-xs font-bold text-[#4B4756]">Sign in with your username or email to play.</p>
                    </div>

                    <div id="auth-login-error" class="hidden cozy-card-flat bg-[#FDE8E8] border-[#C94C4C] px-3 py-2 text-xs font-extrabold text-[#7B1D1D]"></div>

                    <label class="block space-y-1">
                        <span class="block text-xs font-black text-[#3A2E34]">Username or Email</span>
                        <input id="auth-login-identifier" type="text" autocomplete="username" required
                               placeholder="chef_marco or chef@example.com" class="cozy-input">
                    </label>

                    <label class="block space-y-1">
                        <span class="block text-xs font-black text-[#3A2E34]">Password</span>
                        <div class="relative">
                            <input id="auth-login-password" type="password" autocomplete="current-password" required
                                   placeholder="Enter your password" class="cozy-input pr-16">
                            <button type="button" data-toggle-pass="auth-login-password"
                                    class="absolute right-2 top-1/2 -translate-y-1/2 px-2 py-0.5 rounded-lg border border-[#3A2E34] bg-[#FAF4EA] text-[10px] font-black text-[#3A2E34]">
                                Show
                            </button>
                        </div>
                    </label>

                    <label class="inline-flex items-center gap-2 text-xs font-extrabold text-[#4B4756] cursor-pointer">
                        <input id="auth-login-remember" type="checkbox" checked>
                        <span>Remember me</span>
                    </label>

                    <button id="btn-auth-login-submit" type="submit" class="cozy-btn cozy-btn-terracotta w-full py-2.5 text-sm">
                        <img src="/assets/images/ui/icon_flame.webp" alt="" class="w-4 h-4">
                        <span>Sign In &amp; Play</span>
                    </button>

                    <p class="text-center text-xs font-bold text-[#4B4756]">
                        New here?
                        <button type="button" id="btn-auth-goto-register" class="text-[#C0583D] font-black underline">Create an account</button>
                    </p>
                </form>

                <div id="auth-register-wrap" class="hidden space-y-3.5">
                    <div class="flex items-center gap-2 text-[11px] font-black">
                        <span id="auth-step-pill-1" class="px-2.5 py-0.5 rounded-full border-2 border-[#3A2E34] bg-[#E07A5F] text-white">1. Verify Email</span>
                        <span class="text-[#A76A36]">&rarr;</span>
                        <span id="auth-step-pill-2" class="px-2.5 py-0.5 rounded-full border-2 border-[#3A2E34] bg-[#F0E4D2] text-[#4B4756]">2. Account Details</span>
                    </div>

                    <div id="auth-register-stage-1" class="space-y-3">
                        <div>
                            <h1 class="text-lg font-black text-[#3A2E34]">Verify Your Email</h1>
                            <p class="text-xs font-bold text-[#4B4756]">We will send a 6-digit code to your email to confirm your account.</p>
                        </div>

                        <div id="auth-reg1-error" class="hidden cozy-card-flat bg-[#FDE8E8] border-[#C94C4C] px-3 py-2 text-xs font-extrabold text-[#7B1D1D]"></div>
                        <div id="auth-reg1-info" class="hidden cozy-card-flat bg-[#EAF4EE] border-[#568971] px-3 py-2 text-xs font-extrabold text-[#2D5940]"></div>

                        <form id="auth-form-send-otp" class="space-y-2.5" novalidate>
                            <label class="block space-y-1">
                                <span class="block text-xs font-black text-[#3A2E34]">Email Address</span>
                                <input id="auth-reg-email" type="email" autocomplete="email" required
                                       placeholder="you@example.com" class="cozy-input">
                            </label>
                            <button id="btn-auth-send-otp" type="submit" class="cozy-btn cozy-btn-terracotta w-full py-2.5 text-sm">
                                <span>Send Verification Code</span>
                            </button>
                        </form>

                        <form id="auth-form-verify-otp" class="hidden space-y-2.5 pt-2 border-t-2 border-dashed border-[#D9C5A8]" novalidate>
                            <div class="flex items-center justify-between gap-2 text-xs font-extrabold">
                                <span id="auth-otp-sent-info" class="text-[#4B4756] truncate">Enter the 6-digit code sent to your inbox.</span>
                                <button id="btn-auth-change-email" type="button" class="text-[#C0583D] font-black underline shrink-0">Change</button>
                            </div>

                            <label class="block space-y-1">
                                <span class="block text-xs font-black text-[#3A2E34]">6-Digit Code</span>
                                <input id="auth-reg-otp" type="text" inputmode="numeric" maxlength="6" autocomplete="one-time-code" required
                                       placeholder="000000" class="cozy-input auth-otp-input">
                            </label>

                            <div class="flex items-center gap-2">
                                <button id="btn-auth-resend-otp" type="button" class="cozy-btn cozy-btn-cream px-3 py-2 text-xs shrink-0">
                                    Resend Code
                                </button>
                                <button id="btn-auth-verify-otp" type="submit" class="cozy-btn cozy-btn-sage flex-1 py-2 text-sm">
                                    Confirm Code
                                </button>
                            </div>
                        </form>
                    </div>

                    <form id="auth-register-stage-2" class="hidden space-y-3" novalidate>
                        <div>
                            <h1 class="text-lg font-black text-[#3A2E34]">Create Your Account</h1>
                            <div class="mt-1 inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#EAF4EE] border border-[#568971] text-[11px] font-black text-[#2D5940]">
                                <span>Verified:</span>
                                <span id="auth-reg-verified-email"></span>
                            </div>
                        </div>

                        <div id="auth-reg2-error" class="hidden cozy-card-flat bg-[#FDE8E8] border-[#C94C4C] px-3 py-2 text-xs font-extrabold text-[#7B1D1D]"></div>

                        <label class="block space-y-1">
                            <span class="block text-xs font-black text-[#3A2E34]">Username</span>
                            <input id="auth-reg-username" type="text" minlength="3" maxlength="32" autocomplete="username" required
                                   placeholder="Letters, numbers, _ . -" class="cozy-input">
                        </label>

                        <label class="block space-y-1">
                            <span class="block text-xs font-black text-[#3A2E34]">Password</span>
                            <div class="relative">
                                <input id="auth-reg-password" type="password" autocomplete="new-password" required
                                       placeholder="Create a strong password" class="cozy-input pr-16">
                                <button type="button" data-toggle-pass="auth-reg-password"
                                        class="absolute right-2 top-1/2 -translate-y-1/2 px-2 py-0.5 rounded-lg border border-[#3A2E34] bg-[#FAF4EA] text-[10px] font-black text-[#3A2E34]">
                                    Show
                                </button>
                            </div>
                        </label>

                        <label class="block space-y-1">
                            <span class="block text-xs font-black text-[#3A2E34]">Confirm Password</span>
                            <div class="relative">
                                <input id="auth-reg-password-confirm" type="password" autocomplete="new-password" required
                                       placeholder="Re-enter your password" class="cozy-input pr-16">
                                <button type="button" data-toggle-pass="auth-reg-password-confirm"
                                        class="absolute right-2 top-1/2 -translate-y-1/2 px-2 py-0.5 rounded-lg border border-[#3A2E34] bg-[#FAF4EA] text-[10px] font-black text-[#3A2E34]">
                                    Show
                                </button>
                            </div>
                        </label>

                        <div class="cozy-card-flat bg-[#FAF4EA] p-2.5 grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                            <div id="pw-rule-length" class="pw-rule-item" data-valid="false">
                                <span class="pw-rule-dot"></span><span>At least 8 characters</span>
                            </div>
                            <div id="pw-rule-upper" class="pw-rule-item" data-valid="false">
                                <span class="pw-rule-dot"></span><span>1 uppercase letter (A-Z)</span>
                            </div>
                            <div id="pw-rule-number" class="pw-rule-item" data-valid="false">
                                <span class="pw-rule-dot"></span><span>1 number (0-9)</span>
                            </div>
                            <div id="pw-rule-special" class="pw-rule-item" data-valid="false">
                                <span class="pw-rule-dot"></span><span>1 special character (!@#$...)</span>
                            </div>
                            <div id="pw-rule-match" class="pw-rule-item sm:col-span-2" data-valid="false">
                                <span class="pw-rule-dot"></span><span>Passwords match</span>
                            </div>
                        </div>

                        <button id="btn-auth-complete-register" type="submit" class="cozy-btn cozy-btn-sage w-full py-2.5 text-sm">
                            <img src="/assets/images/ui/icon_check.webp" alt="" class="w-4 h-4">
                            <span>Create Account &amp; Play</span>
                        </button>
                    </form>

                    <p class="text-center text-xs font-bold text-[#4B4756]">
                        Already have an account?
                        <button type="button" id="btn-auth-goto-login" class="text-[#C0583D] font-black underline">Sign in</button>
                    </p>
                </div>
            </div>
        </div>
    </div>
</section>