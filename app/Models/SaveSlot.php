<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Str;

class SaveSlot extends Model
{
    protected $guarded = [];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'slot_number' => 'integer',
            'is_empty' => 'boolean',
            'has_started' => 'boolean',
            'profile_setup_done' => 'boolean',
            'current_day' => 'integer',
            'story_day_offset' => 'integer',
            'current_chapter' => 'integer',
            'coins' => 'integer',
            'gems' => 'integer',
            'chef_level' => 'integer',
            'chef_xp' => 'integer',
            'total_pizzas_served' => 'integer',
            'total_orders_served' => 'integer',
            'current_perfect_streak' => 'integer',
            'best_perfect_streak' => 'integer',
            'lifetime_coins_earned' => 'integer',
            'zero_waste_days_streak' => 'integer',
            'best_zero_waste_streak' => 'integer',
            'fever_pies_served' => 'integer',
            'fast_rush_orders' => 'integer',
            'state_json' => 'array',
        ];
    }

    /**
     * @return array<string, string>
     */
    public static function defaultEquippedDecor(): array
    {
        return [
            'wallpaper' => 'wall_cream',
            'flooring' => 'floor_oak',
            'counter' => 'counter_pine',
            'ovenSkin' => 'oven_brick',
            'tables' => 'table_bistro',
            'wallArt' => 'art_slice',
            'counterLeft' => 'top_plant',
            'counterRight' => 'top_tip_jar',
            'pizzaBox' => 'box_kraft',
        ];
    }

    /**
     * @return list<string>
     */
    public static function defaultOwnedDecor(): array
    {
        return [
            'wall_cream',
            'floor_oak',
            'counter_pine',
            'oven_brick',
            'table_bistro',
            'art_slice',
            'top_plant',
            'top_tip_jar',
            'box_kraft',
        ];
    }

    /**
     * @return array<string, string>
     */
    public static function defaultEquippedKitchenSkins(): array
    {
        return [
            'prepSkin' => 'prep_classic_stainless',
            'sliceSkin' => 'slice_warm_oak',
        ];
    }

    /**
     * @return list<string>
     */
    public static function defaultOwnedKitchenSkins(): array
    {
        return [
            'prep_classic_stainless',
            'slice_warm_oak',
        ];
    }

    /**
     * @return array<string, string>
     */
    public static function defaultEquippedExteriorSkins(): array
    {
        return [
            'awning' => 'awning_terracotta',
            'planter' => 'planter_oak_herbs',
            'streetSign' => 'street_sign_wood',
        ];
    }

    /**
     * @return list<string>
     */
    public static function defaultOwnedExteriorSkins(): array
    {
        return [
            'awning_terracotta',
            'planter_oak_herbs',
            'street_sign_wood',
        ];
    }

    /**
     * @return array<string, int>
     */
    public static function defaultUpgradeTiers(): array
    {
        return [
            'turbo_oven' => 0,
            'auto_slicer' => 0,
            'smart_ladle' => 0,
            'warming_lamp' => 0,
            'golden_tip_jar' => 0,
            'double_oven_rack' => 0,
            'stone_heat_deck' => 0,
            'artisan_flour_mill' => 0,
            'express_prep_counter' => 0,
            'vip_reservation_book' => 0,
            'pantry_shelves' => 0,
            'dining_annex' => 1,
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public static function defaultStateJson(): array
    {
        return [
            'saveGeneration' => (string) Str::uuid(),
            'completedStoryBeats' => [],
            'attemptedStoryOrders' => [],
            'perfectStoryOrders' => [],
            'beatChoiceScores' => [],
            'chapterRetryUnlocked' => [],
            'completedChapters' => [],
            'chapterChoicePoints' => [],
            'chapterStoryOrderPoints' => [],
            'chapterPerfectPies' => [],
            'unlockedIngredients' => ['pepperoni', 'mushroom', 'basil'],
            'unlockedRecipes' => ['classic_cheese', 'pepperoni_classic', 'margherita'],
            'ownedDecorIds' => self::defaultOwnedDecor(),
            'equippedDecor' => self::defaultEquippedDecor(),
            'ownedKitchenSkinIds' => self::defaultOwnedKitchenSkins(),
            'equippedKitchenSkins' => self::defaultEquippedKitchenSkins(),
            'ownedExteriorSkinIds' => self::defaultOwnedExteriorSkins(),
            'equippedExteriorSkins' => self::defaultEquippedExteriorSkins(),
            'viralBuzzDay' => 0,
            'upgradeTiers' => self::defaultUpgradeTiers(),
            'hiredStaffLevels' => [],
            'activeStaffIds' => [],
            'seenTutorials' => [],
            'claimedAchievementStages' => [],
            'characterAffinity' => ['nonno_bruno' => 10],
            'unlockedKeepsakes' => [],
            'unlockedSignatures' => [],
            'unlockedToppingBuddies' => [],
            'recentDays' => [],
        ];
    }

    /**
     * @return BelongsTo<PlayerProfile, $this>
     */
    public function profile(): BelongsTo
    {
        return $this->belongsTo(PlayerProfile::class, 'player_profile_id');
    }

    /**
     * @return HasMany<SaveSlotCharacterAffinity, $this>
     */
    public function affinities(): HasMany
    {
        return $this->hasMany(SaveSlotCharacterAffinity::class, 'save_slot_id');
    }

    /**
     * @return HasMany<SaveSlotDecor, $this>
     */
    public function decor(): HasMany
    {
        return $this->hasMany(SaveSlotDecor::class, 'save_slot_id');
    }

    /**
     * @return HasMany<SaveSlotKitchenSkin, $this>
     */
    public function kitchenSkins(): HasMany
    {
        return $this->hasMany(SaveSlotKitchenSkin::class, 'save_slot_id');
    }

    /**
     * @return HasMany<SaveSlotExteriorSkin, $this>
     */
    public function exteriorSkins(): HasMany
    {
        return $this->hasMany(SaveSlotExteriorSkin::class, 'save_slot_id');
    }

    /**
     * @return HasMany<SaveSlotGardenPlot, $this>
     */
    public function gardenPlots(): HasMany
    {
        return $this->hasMany(SaveSlotGardenPlot::class, 'save_slot_id')->orderBy('plot_index');
    }

    /**
     * @return HasMany<SaveSlotUpgrade, $this>
     */
    public function upgrades(): HasMany
    {
        return $this->hasMany(SaveSlotUpgrade::class, 'save_slot_id');
    }

    /**
     * @return HasMany<SaveSlotStaff, $this>
     */
    public function staff(): HasMany
    {
        return $this->hasMany(SaveSlotStaff::class, 'save_slot_id');
    }

    /**
     * @return HasMany<SaveSlotAchievement, $this>
     */
    public function achievements(): HasMany
    {
        return $this->hasMany(SaveSlotAchievement::class, 'save_slot_id');
    }

    /**
     * @return HasMany<DailyLedger, $this>
     */
    public function ledgers(): HasMany
    {
        return $this->hasMany(DailyLedger::class, 'save_slot_id')->orderBy('day');
    }

    /**
     * @return HasMany<EventLog, $this>
     */
    public function events(): HasMany
    {
        return $this->hasMany(EventLog::class, 'save_slot_id')->latest('id');
    }
}
