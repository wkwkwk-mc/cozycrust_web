<?php

namespace App\Services;

use App\Models\Achievement;
use App\Models\Chapter;
use App\Models\Character;
use App\Models\DecorItem;
use App\Models\ExteriorSkin;
use App\Models\Ingredient;
use App\Models\KitchenSkin;
use App\Models\OrderTemplate;
use App\Models\Recipe;
use App\Models\SeasonalPack;
use App\Models\SideItem;
use App\Models\StaffMember;
use App\Models\Upgrade;
use Closure;
use Illuminate\Database\Eloquent\Collection as EloquentCollection;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Cache;
use Throwable;

class GameCatalogService
{
    public const int DAILY_RENT_BASE = 30;

    public const int XP_PER_LEVEL_BASE = 150;

    public const int DAYS_PER_CHAPTER = 6;

    public const int TOTAL_STORY_DAYS = 45 * self::DAYS_PER_CHAPTER;

    public const int STANDARD_TOPPING_COUNT = 6;

    public const int KEEPSAKE_AFFINITY_GOAL = 50;

    public const int SIGNATURE_AFFINITY_GOAL = 100;

    private const string CACHE_PREFIX = 'cozycrust.catalog.v2.';

    private const int CACHE_TTL_SECONDS = 3600;

    /** @var Collection<string, Ingredient>|null */
    private ?Collection $ingredients = null;

    /** @var Collection<string, Recipe>|null */
    private ?Collection $recipes = null;

    /** @var Collection<string, DecorItem>|null */
    private ?Collection $decorItems = null;

    /** @var Collection<string, KitchenSkin>|null */
    private ?Collection $kitchenSkins = null;

    /** @var Collection<string, SideItem>|null */
    private ?Collection $sideItems = null;

    /** @var Collection<string, ExteriorSkin>|null */
    private ?Collection $exteriorSkins = null;

    /** @var Collection<string, SeasonalPack>|null */
    private ?Collection $seasonalPacks = null;

    /** @var Collection<string, Upgrade>|null */
    private ?Collection $upgrades = null;

    /** @var Collection<string, StaffMember>|null */
    private ?Collection $staffMembers = null;

    /** @var Collection<string, Achievement>|null */
    private ?Collection $achievements = null;

    /** @var Collection<string, Character>|null */
    private ?Collection $characters = null;

    /** @var array<string, Character>|null */
    private ?array $charactersByKeepsake = null;

    /** @var array<string, Character>|null */
    private ?array $charactersBySignature = null;

    /** @var Collection<int, Chapter>|null */
    private ?Collection $chapters = null;

    /** @var array<int, Chapter>|null */
    private ?array $chapterByDay = null;

    /** @var Collection<int, OrderTemplate>|null */
    private ?Collection $orderTemplates = null;

    public static function xpNeededForLevel(int $level): int
    {
        return self::XP_PER_LEVEL_BASE + max(0, $level - 1) * 85;
    }

    public static function clearCache(): void
    {
        $keys = [
            'ingredients',
            'recipes',
            'decor_items',
            'kitchen_skins',
            'side_items',
            'exterior_skins',
            'seasonal_packs',
            'upgrades',
            'staff_members',
            'achievements',
            'characters',
            'chapters',
            'order_templates',
            'client_export',
        ];

        try {
            $store = Cache::store('file');
            foreach ($keys as $key) {
                $store->forget(self::CACHE_PREFIX.$key);
            }
        } catch (Throwable) {
        }
    }

    /**
     * Cache a catalog payload in the file store.
     *
     * Empty payloads are never cached (and are ignored if found in the cache), so
     * hitting the game before the database is migrated/seeded can't "freeze" an
     * empty catalog for the whole TTL.
     *
     * @param  Closure(): array<mixed>  $resolver
     * @param  (Closure(array<mixed>): bool)|null  $isCacheable
     * @return array<mixed>
     */
    private function rememberArray(string $key, Closure $resolver, ?Closure $isCacheable = null): array
    {
        if (app()->environment('testing')) {
            return $resolver();
        }

        $isCacheable ??= fn (array $payload): bool => $payload !== [];

        try {
            $store = Cache::store('file');
            $fullKey = self::CACHE_PREFIX.$key;
            $cached = $store->get($fullKey);
            if (is_array($cached) && $isCacheable($cached)) {
                return $cached;
            }

            $fresh = $resolver();

            if ($isCacheable($fresh)) {
                $store->put($fullKey, $fresh, self::CACHE_TTL_SECONDS);
            } else {
                $store->forget($fullKey);
            }

            return $fresh;
        } catch (Throwable) {
            return $resolver();
        }
    }

    /**
     * The client export is only worth caching once the core catalogs are seeded.
     *
     * @param  array<string, mixed>  $payload
     */
    private static function isCompleteClientExport(array $payload): bool
    {
        foreach (['ingredients', 'recipes', 'decorItems', 'chapters'] as $section) {
            if (empty($payload[$section])) {
                return false;
            }
        }

        return true;
    }

    /**
     * @template TModel of Model
     *
     * @param  class-string<TModel>  $modelClass
     * @param  Closure(): Collection<int, TModel>  $query
     * @return Collection<array-key, TModel>
     */
    private function rememberModels(string $cacheKey, string $modelClass, Closure $query, ?string $keyBy = 'id'): Collection
    {
        if (app()->environment('testing')) {
            $models = $query();

            return $keyBy !== null ? $models->keyBy($keyBy) : $models;
        }

        $rows = $this->rememberArray($cacheKey, fn (): array => $query()
            ->map(fn (Model $m): array => $m->getAttributes())
            ->values()
            ->all());

        /** @var Model $prototype */
        $prototype = new $modelClass;
        $collection = new EloquentCollection(
            array_map(fn (array $attrs): Model => $prototype->newFromBuilder($attrs), $rows)
        );

        return $keyBy !== null ? $collection->keyBy($keyBy) : $collection;
    }

    /**
     * @return Collection<string, Ingredient>
     */
    public function ingredients(): Collection
    {
        return $this->ingredients ??= $this->rememberModels(
            'ingredients',
            Ingredient::class,
            fn (): Collection => Ingredient::orderBy('sort_order')->get()
        );
    }

    public function ingredientById(string $id): ?Ingredient
    {
        return $this->ingredients()->get($id);
    }

    /**
     * @return Collection<string, Recipe>
     */
    public function recipes(): Collection
    {
        return $this->recipes ??= $this->rememberModels(
            'recipes',
            Recipe::class,
            fn (): Collection => Recipe::orderBy('sort_order')->get()
        );
    }

    /**
     * @return Collection<string, DecorItem>
     */
    public function decorItems(): Collection
    {
        return $this->decorItems ??= $this->rememberModels(
            'decor_items',
            DecorItem::class,
            fn (): Collection => DecorItem::orderBy('sort_order')->get()
        );
    }

    public function decorById(string $id): ?DecorItem
    {
        return $this->decorItems()->get($id);
    }

    /**
     * @return Collection<string, KitchenSkin>
     */
    public function kitchenSkins(): Collection
    {
        return $this->kitchenSkins ??= $this->rememberModels(
            'kitchen_skins',
            KitchenSkin::class,
            fn (): Collection => KitchenSkin::orderBy('sort_order')->get()
        );
    }

    public function kitchenSkinById(string $id): ?KitchenSkin
    {
        return $this->kitchenSkins()->get($id);
    }

    /**
     * @return Collection<string, SideItem>
     */
    public function sideItems(): Collection
    {
        return $this->sideItems ??= $this->rememberModels(
            'side_items',
            SideItem::class,
            fn (): Collection => SideItem::orderBy('sort_order')->get()
        );
    }

    public function sideItemById(string $id): ?SideItem
    {
        return $this->sideItems()->get($id);
    }

    /**
     * @return Collection<string, ExteriorSkin>
     */
    public function exteriorSkins(): Collection
    {
        return $this->exteriorSkins ??= $this->rememberModels(
            'exterior_skins',
            ExteriorSkin::class,
            fn (): Collection => ExteriorSkin::orderBy('sort_order')->get()
        );
    }

    public function exteriorSkinById(string $id): ?ExteriorSkin
    {
        return $this->exteriorSkins()->get($id);
    }

    /**
     * @return Collection<string, SeasonalPack>
     */
    public function seasonalPacks(): Collection
    {
        return $this->seasonalPacks ??= $this->rememberModels(
            'seasonal_packs',
            SeasonalPack::class,
            fn (): Collection => SeasonalPack::orderBy('sort_order')->get()
        );
    }

    /**
     * @return Collection<string, Upgrade>
     */
    public function upgrades(): Collection
    {
        return $this->upgrades ??= $this->rememberModels(
            'upgrades',
            Upgrade::class,
            fn (): Collection => Upgrade::orderBy('sort_order')->get()
        );
    }

    /**
     * @return Collection<string, StaffMember>
     */
    public function staffMembers(): Collection
    {
        return $this->staffMembers ??= $this->rememberModels(
            'staff_members',
            StaffMember::class,
            fn (): Collection => StaffMember::orderBy('sort_order')->get()
        );
    }

    /**
     * @return Collection<string, Achievement>
     */
    public function achievements(): Collection
    {
        return $this->achievements ??= $this->rememberModels(
            'achievements',
            Achievement::class,
            fn (): Collection => Achievement::orderBy('sort_order')->get()
        );
    }

    /**
     * @return Collection<string, Character>
     */
    public function characters(): Collection
    {
        return $this->characters ??= $this->rememberModels(
            'characters',
            Character::class,
            fn (): Collection => Character::orderBy('unlock_day')->orderBy('id')->get()
        );
    }

    public function characterById(string $id): ?Character
    {
        return $this->characters()->get($id) ?? $this->characters()->first();
    }

    public function characterByKeepsakeId(string $keepsakeId): ?Character
    {
        if ($this->charactersByKeepsake === null) {
            $this->charactersByKeepsake = [];
            foreach ($this->characters() as $c) {
                if ($c->keepsake_id !== null) {
                    $this->charactersByKeepsake[$c->keepsake_id] = $c;
                }
            }
        }

        return $this->charactersByKeepsake[$keepsakeId] ?? null;
    }

    public function characterBySignatureId(string $signatureId): ?Character
    {
        if ($this->charactersBySignature === null) {
            $this->charactersBySignature = [];
            foreach ($this->characters() as $c) {
                if ($c->signature_id !== null) {
                    $this->charactersBySignature[$c->signature_id] = $c;
                }
            }
        }

        return $this->charactersBySignature[$signatureId] ?? null;
    }

    /**
     * @return Collection<int, Chapter>
     */
    public function chapters(): Collection
    {
        if ($this->chapters !== null) {
            return $this->chapters;
        }

        if (app()->environment('testing')) {
            return $this->chapters = Chapter::with('beats')
                ->orderBy('chapter_number')
                ->get()
                ->keyBy('chapter_number');
        }

        $rows = $this->rememberArray('chapters', fn (): array => Chapter::with('beats')
            ->orderBy('chapter_number')
            ->get()
            ->map(fn (Chapter $ch): array => [
                'attributes' => $ch->getAttributes(),
                'beats' => $ch->beats->map(fn (Model $b): array => $b->getAttributes())->values()->all(),
            ])
            ->values()
            ->all());

        $chapterPrototype = new Chapter;
        $beatPrototype = $chapterPrototype->beats()->getRelated();
        $items = [];

        foreach ($rows as $row) {
            /** @var Chapter $chapter */
            $chapter = $chapterPrototype->newFromBuilder($row['attributes']);
            $beats = new EloquentCollection(
                array_map(fn (array $b): Model => $beatPrototype->newFromBuilder($b), $row['beats'] ?? [])
            );
            $chapter->setRelation('beats', $beats);
            $items[] = $chapter;
        }

        return $this->chapters = (new EloquentCollection($items))->keyBy('chapter_number');
    }

    public function fullPackGemPrice(SeasonalPack $pack): int
    {
        $chapter = $this->decorItems()->only($pack->decor_ids_json)->max('required_chapter') ?? 1;

        return 125 + (int) round(4.5 * min(45, $chapter));
    }

    public function chapterForDay(int $storyDay): ?Chapter
    {
        if ($this->chapterByDay === null) {
            $this->chapterByDay = [];
            foreach ($this->chapters() as $chapter) {
                for ($d = (int) $chapter->start_day; $d <= (int) $chapter->end_day; $d++) {
                    $this->chapterByDay[$d] = $chapter;
                }
            }
        }

        return $this->chapterByDay[$storyDay] ?? $this->chapters()->last();
    }

    /**
     * @return Collection<int, OrderTemplate>
     */
    public function orderTemplates(): Collection
    {
        return $this->orderTemplates ??= $this->rememberModels(
            'order_templates',
            OrderTemplate::class,
            fn (): Collection => OrderTemplate::orderBy('id')->get(),
            null
        );
    }

    /**
     * @return array<string, mixed>
     */
    public function exportClientCatalogs(): array
    {
        return $this->rememberArray('client_export', fn (): array => [
            'constants' => [
                'dailyRentBase' => self::DAILY_RENT_BASE,
                'xpPerLevelBase' => self::XP_PER_LEVEL_BASE,
                'daysPerChapter' => self::DAYS_PER_CHAPTER,
                'totalStoryDays' => self::TOTAL_STORY_DAYS,
                'standardToppingCount' => self::STANDARD_TOPPING_COUNT,
                'keepsakeAffinityGoal' => self::KEEPSAKE_AFFINITY_GOAL,
                'signatureAffinityGoal' => self::SIGNATURE_AFFINITY_GOAL,
            ],
            'ingredients' => $this->ingredients()->values()->map(fn (Ingredient $i): array => [
                'id' => $i->id,
                'name' => $i->name,
                'shortName' => $i->short_name,
                'description' => $i->description,
                'costPerPortion' => $i->cost_per_portion,
                'standardPortion' => $i->standard_portion,
                'unlockLevel' => $i->unlock_level,
                'unlockChapter' => $i->unlock_chapter,
                'assetPath' => $i->asset_path,
                'buddyCoinCost' => $i->buddy_coin_cost,
                'buddyGemCost' => $i->buddy_gem_cost,
            ])->all(),
            'recipes' => $this->recipes()->values()->map(fn (Recipe $r): array => [
                'id' => $r->id,
                'name' => $r->name,
                'description' => $r->description,
                'dough' => $r->dough,
                'sauce' => $r->sauce,
                'hasCheese' => $r->has_cheese,
                'toppings' => $r->toppings_json,
                'defaultSlices' => $r->default_slices,
                'basePrice' => $r->base_price,
                'unlockLevel' => $r->unlock_level,
                'unlockChapter' => $r->unlock_chapter,
                'iconAsset' => 'assets/images/ui/recipe_'.$r->id.'.webp',
            ])->all(),
            'decorItems' => $this->decorItems()->values()->map(fn (DecorItem $d): array => [
                'id' => $d->id,
                'name' => $d->name,
                'description' => $d->description,
                'slot' => $d->slot,
                'priceCoins' => $d->price_coins,
                'priceGems' => $d->price_gems,
                'requiredChapter' => $d->required_chapter,
                'previewAsset' => $d->preview_asset,
                'sceneAsset' => $d->scene_asset,
                'framePrefix' => $d->frame_prefix,
                'frameCount' => $d->frame_count,
                'tipBonusPct' => $d->tip_bonus_pct,
                'patienceBonusPct' => $d->patience_bonus_pct,
                'ovenSpeedBonusPct' => $d->oven_speed_bonus_pct,
                'xpBonusPct' => $d->xp_bonus_pct,
                'extraGuests' => $d->extra_guests,
                'buffSummary' => $d->buff_summary,
            ])->all(),
            'kitchenSkins' => $this->kitchenSkins()->values()->map(fn (KitchenSkin $k): array => [
                'id' => $k->id,
                'slot' => $k->slot,
                'name' => $k->name,
                'description' => $k->description,
                'priceCoins' => $k->price_coins,
                'priceGems' => $k->price_gems,
                'requiredChapter' => $k->required_chapter,
                'previewAsset' => $k->preview_asset,
                'sceneAsset' => $k->scene_asset,
                'tipBonusPct' => $k->tip_bonus_pct,
                'patienceBonusPct' => $k->patience_bonus_pct,
                'ovenSpeedBonusPct' => $k->oven_speed_bonus_pct,
                'xpBonusPct' => $k->xp_bonus_pct,
                'buffSummary' => $k->buff_summary,
            ])->all(),
            'sideItems' => $this->sideItems()->values()->map(fn (SideItem $s): array => [
                'id' => $s->id,
                'name' => $s->name,
                'category' => $s->category,
                'description' => $s->description,
                'priceCoins' => $s->price_coins,
                'pantryCost' => $s->pantry_cost,
                'unlockDay' => $s->unlock_day,
                'iconAsset' => $s->icon_asset,
            ])->all(),
            'exteriorSkins' => $this->exteriorSkins()->values()->map(fn (ExteriorSkin $e): array => [
                'id' => $e->id,
                'slot' => $e->slot,
                'name' => $e->name,
                'description' => $e->description,
                'priceCoins' => $e->price_coins,
                'priceGems' => $e->price_gems,
                'requiredChapter' => $e->required_chapter,
                'previewAsset' => $e->preview_asset,
                'sceneAsset' => $e->scene_asset,
                'tipBonusPct' => $e->tip_bonus_pct,
                'patienceBonusPct' => $e->patience_bonus_pct,
                'buffSummary' => $e->buff_summary,
            ])->all(),
            'seasonalPacks' => $this->seasonalPacks()->values()->map(fn (SeasonalPack $p): array => [
                'id' => $p->id,
                'title' => $p->title,
                'seasonTag' => $p->season_tag,
                'description' => $p->description,
                'decorIds' => $p->decor_ids_json,
                'discountPct' => $p->discount_pct,
                'fullPriceGems' => $this->fullPackGemPrice($p),
                'setBonusMinPieces' => $p->set_bonus_min_pieces,
                'setBonusLabel' => $p->set_bonus_label,
                'setTipBonusPct' => $p->set_tip_bonus_pct,
                'setPatienceBonusPct' => $p->set_patience_bonus_pct,
                'setOvenSpeedBonusPct' => $p->set_oven_speed_bonus_pct,
                'setXpBonusPct' => $p->set_xp_bonus_pct,
                'setExtraGuests' => $p->set_extra_guests,
            ])->all(),
            'upgrades' => $this->upgrades()->values()->map(fn (Upgrade $u): array => [
                'id' => $u->id,
                'name' => $u->name,
                'description' => $u->description,
                'iconAsset' => $u->icon_asset,
                'maxTier' => $u->max_tier,
                'tierCosts' => $u->tier_costs_json,
                'tierBenefits' => $u->tier_benefits_json,
            ])->all(),
            'staffMembers' => $this->staffMembers()->values()->map(fn (StaffMember $s): array => [
                'id' => $s->id,
                'name' => $s->name,
                'title' => $s->title,
                'bio' => $s->bio,
                'role' => $s->role,
                'unlockDay' => $s->unlock_day,
                'hireCoins' => $s->hire_coins,
                'hireGems' => $s->hire_gems,
                'upgradeCosts' => $s->upgrade_costs_json,
                'levelPerks' => $s->level_perks_json,
                'assetPath' => $s->asset_path,
            ])->all(),
            'achievements' => $this->achievements()->values()->map(fn (Achievement $a): array => [
                'id' => $a->id,
                'title' => $a->title,
                'description' => $a->description,
                'statKey' => $a->stat_key,
                'isSecret' => $a->is_secret,
                'secretHint' => $a->secret_hint,
                'stages' => $a->stages_json,
            ])->all(),
            'characters' => $this->characters()->values()->map(fn (Character $c): array => [
                'id' => $c->id,
                'name' => $c->name,
                'role' => $c->role,
                'personality' => $c->personality,
                'bio' => $c->bio,
                'favoriteRecipe' => $c->favorite_recipe,
                'voicePitch' => $c->voice_pitch,
                'unlockDay' => $c->unlock_day,
                'keepsakeId' => $c->keepsake_id,
                'keepsakeTitle' => $c->keepsake_title,
                'keepsakeDescription' => $c->keepsake_description,
                'perkLabel' => $c->keepsake_perk_label,
                'tipBonusPct' => $c->tip_bonus_pct,
                'patienceBonusPct' => $c->patience_bonus_pct,
                'xpBonusPct' => $c->xp_bonus_pct,
                'signatureId' => $c->signature_id,
                'signatureName' => $c->signature_name,
                'signatureOrderLine' => $c->signature_order_line,
                'signatureClarifyLine' => $c->signature_clarify_line,
                'signaturePerfectLine' => $c->signature_perfect_line,
                'signatureSpec' => $c->signature_spec_json,
            ])->all(),
            'chapters' => $this->chapters()->values()->map(fn (Chapter $ch): array => [
                'chapterNumber' => $ch->chapter_number,
                'title' => $ch->title,
                'summary' => $ch->summary,
                'startDay' => $ch->start_day,
                'endDay' => $ch->end_day,
                'rewardCoins' => $ch->reward_coins,
                'rewardGems' => $ch->reward_gems,
                'unlockSummary' => $ch->unlock_summary,
                'beats' => $ch->beats->map(fn ($b): array => [
                    'id' => $b->id,
                    'triggerDay' => $b->trigger_day,
                    'title' => $b->title,
                    'headline' => $b->headline,
                    'newsBody' => $b->news_body,
                    'hasChoices' => collect($b->lines_json)->contains(fn (array $l): bool => ! empty($l['choices'])),
                    'lines' => $b->lines_json,
                    'featuredOrder' => $b->featured_order_json,
                    'hasFeaturedOrder' => $b->featured_order_json !== null,
                ])->values()->all(),
            ])->all(),
        ], self::isCompleteClientExport(...));
    }
}
