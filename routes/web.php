<?php

use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\GameBootstrapController;
use App\Http\Controllers\Api\GamePlayController;
use App\Http\Controllers\Api\PizzeriaExtrasController;
use App\Http\Controllers\Api\ShopManagementController;
use App\Http\Controllers\GamePageController;
use Illuminate\Support\Facades\Route;

Route::get('/manifest.webmanifest', [GamePageController::class, 'manifest'])->name('manifest');

Route::middleware(['desktop.or.tablet'])->group(function (): void {
    Route::get('/', [GamePageController::class, 'index'])->name('game.index');

    Route::prefix('api/v1')->name('api.v1.')->group(function (): void {
        Route::prefix('auth')->name('auth.')->group(function (): void {
            Route::post('/register/send-otp', [AuthController::class, 'sendRegistrationOtp'])
                ->middleware('throttle:auth-otp-send')
                ->name('register.send_otp');
            Route::post('/register/verify-otp', [AuthController::class, 'verifyRegistrationOtp'])
                ->middleware('throttle:auth-otp-verify')
                ->name('register.verify_otp');
            Route::post('/register/complete', [AuthController::class, 'completeRegistration'])
                ->middleware('throttle:auth-otp-verify')
                ->name('register.complete');
            Route::post('/login', [AuthController::class, 'login'])
                ->middleware('throttle:auth-login')
                ->name('login');
            Route::post('/logout', [AuthController::class, 'logout'])
                ->middleware('auth')
                ->name('logout');
        });

        Route::middleware(['auth'])->group(function (): void {
            Route::get('/bootstrap', [GameBootstrapController::class, 'bootstrap'])->name('bootstrap');
            Route::post('/slots/switch', [GameBootstrapController::class, 'switchSlot'])->name('slots.switch');
            Route::post('/slots/fresh', [GameBootstrapController::class, 'startFreshInSlot'])->name('slots.fresh');
            Route::delete('/slots/{slotNumber}', [GameBootstrapController::class, 'deleteSlot'])->name('slots.delete');
            Route::post('/profile/setup', [GameBootstrapController::class, 'updateProfileSetup'])->name('profile.setup');
            Route::post('/game/start', [GameBootstrapController::class, 'ensureStarted'])->name('game.start');
            Route::post('/settings', [GameBootstrapController::class, 'updateSettings'])->name('settings');

            Route::post('/day/clock', [GamePlayController::class, 'checkpointClock'])->name('day.clock');
            Route::post('/day/start', [GamePlayController::class, 'startDay'])->name('day.start');
            Route::post('/story/choice', [GamePlayController::class, 'recordStoryChoice'])->name('story.choice');
            Route::post('/story/beat-complete', [GamePlayController::class, 'completeStoryBeat'])->name('story.beat');
            Route::post('/story/finalize-mastery', [GamePlayController::class, 'finalizeChapterMastery'])->name('story.mastery');
            Route::post('/order/complete', [GamePlayController::class, 'completeOrder'])->name('order.complete');
            Route::post('/quest/claim', [GamePlayController::class, 'claimDailyQuest'])->name('quest.claim');
            Route::post('/day/complete', [GamePlayController::class, 'completeDay'])->name('day.complete');
            Route::post('/tutorial/seen', [GamePlayController::class, 'markTutorialSeen'])->name('tutorial.seen');

            Route::post('/shop/pantry/restock', [ShopManagementController::class, 'restock'])->name('shop.pantry.restock');
            Route::post('/shop/decor/buy', [ShopManagementController::class, 'purchaseDecor'])->name('shop.decor.buy');
            Route::post('/shop/decor/equip', [ShopManagementController::class, 'equipDecor'])->name('shop.decor.equip');
            Route::post('/shop/decor/unequip', [ShopManagementController::class, 'unequipDecor'])->name('shop.decor.unequip');
            Route::post('/shop/kitchen-skin/buy', [ShopManagementController::class, 'purchaseKitchenSkin'])->name('shop.kitchen_skin.buy');
            Route::post('/shop/kitchen-skin/equip', [ShopManagementController::class, 'equipKitchenSkin'])->name('shop.kitchen_skin.equip');
            Route::post('/shop/exterior-skin/buy', [ShopManagementController::class, 'purchaseExteriorSkin'])->name('shop.exterior_skin.buy');
            Route::post('/shop/exterior-skin/equip', [ShopManagementController::class, 'equipExteriorSkin'])->name('shop.exterior_skin.equip');
            Route::post('/garden/plant', [PizzeriaExtrasController::class, 'plantGarden'])->name('garden.plant');
            Route::post('/garden/water', [PizzeriaExtrasController::class, 'waterGarden'])->name('garden.water');
            Route::post('/garden/harvest', [PizzeriaExtrasController::class, 'harvestGarden'])->name('garden.harvest');
            Route::get('/challenge/today', [PizzeriaExtrasController::class, 'dailyChallengeToday'])->name('challenge.today');
            Route::post('/challenge/submit', [PizzeriaExtrasController::class, 'submitDailyChallenge'])->name('challenge.submit');
            Route::post('/shop/pack/buy', [ShopManagementController::class, 'purchaseSeasonalPack'])->name('shop.pack.buy');
            Route::post('/shop/pack/apply', [ShopManagementController::class, 'applySeasonalPack'])->name('shop.pack.apply');
            Route::post('/shop/upgrade/buy', [ShopManagementController::class, 'purchaseUpgrade'])->name('shop.upgrade.buy');
            Route::post('/staff/hire', [ShopManagementController::class, 'hireOrUpgradeStaff'])->name('staff.hire');
            Route::post('/staff/toggle', [ShopManagementController::class, 'toggleStaffShift'])->name('staff.toggle');
            Route::post('/buddy/buy', [ShopManagementController::class, 'purchaseToppingBuddy'])->name('buddy.buy');
            Route::post('/achievement/claim', [ShopManagementController::class, 'claimAchievementStage'])->name('achievement.claim');
        });
    });
});
