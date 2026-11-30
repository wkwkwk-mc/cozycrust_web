<?php

namespace Database\Seeders;

use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;
use RuntimeException;

class GameDataSeeder extends Seeder
{
    /**
     * Seed static Cozy Crust narrative, catalog, and progression records.
     */
    public function run(): void
    {
        $catalogsPath = database_path('data/catalogs.json');
        $chaptersPath = database_path('data/chapters.json');
        $dialoguesPath = database_path('data/dialogues.json');

        $catalogs = json_decode((string) file_get_contents($catalogsPath), true);
        $chaptersData = json_decode((string) file_get_contents($chaptersPath), true);
        $dialoguesData = json_decode((string) file_get_contents($dialoguesPath), true);

        if (! is_array($catalogs) || ! is_array($chaptersData) || ! is_array($dialoguesData)) {
            throw new RuntimeException('Unable to decode Cozy Crust seed JSON payloads.');
        }

        $keepsakesByChar = [];
        foreach ($catalogs['keepsakes'] ?? [] as $k) {
            $keepsakesByChar[$k['characterId']] = $k;
        }

        DB::transaction(function () use ($catalogs, $chaptersData, $dialoguesData, $keepsakesByChar): void {
            $characterRows = [];
            foreach ($dialoguesData['characters'] ?? [] as $char) {
                $k = $keepsakesByChar[$char['id']] ?? null;
                $characterRows[] = [
                    'id' => $char['id'],
                    'name' => $char['name'],
                    'role' => $char['role'],
                    'personality' => $char['personality'],
                    'bio' => $char['bio'],
                    'favorite_recipe' => $char['favoriteRecipe'],
                    'voice_pitch' => $char['voicePitch'] ?? 'mid',
                    'unlock_day' => (int) ($char['unlockDay'] ?? 1),
                    'keepsake_id' => $k['keepsakeId'] ?? null,
                    'keepsake_title' => $k['keepsakeTitle'] ?? null,
                    'keepsake_description' => $k['keepsakeDescription'] ?? null,
                    'keepsake_perk_label' => $k['perkLabel'] ?? null,
                    'tip_bonus_pct' => (float) ($k['tipBonusPct'] ?? 0),
                    'patience_bonus_pct' => (float) ($k['patienceBonusPct'] ?? 0),
                    'xp_bonus_pct' => (float) ($k['xpBonusPct'] ?? 0),
                    'signature_id' => $k['signatureId'] ?? null,
                    'signature_name' => $k['signatureName'] ?? null,
                    'signature_order_line' => $k['signatureOrderLine'] ?? null,
                    'signature_clarify_line' => $k['signatureClarifyLine'] ?? null,
                    'signature_perfect_line' => $k['signaturePerfectLine'] ?? null,
                    'signature_spec_json' => isset($k['signatureSpec'])
                        ? json_encode($k['signatureSpec'], JSON_THROW_ON_ERROR)
                        : null,
                ];
            }
            DB::table('characters')->upsert($characterRows, ['id']);

            $chapterRows = [];
            $beatRows = [];
            foreach ($chaptersData['chapters'] ?? [] as $ch) {
                $chapterRows[] = [
                    'chapter_number' => (int) $ch['chapterNumber'],
                    'title' => $ch['title'],
                    'summary' => $ch['summary'],
                    'start_day' => (int) $ch['startDay'],
                    'end_day' => (int) $ch['endDay'],
                    'reward_coins' => (int) ($ch['rewardCoins'] ?? 80),
                    'reward_gems' => (int) ($ch['rewardGems'] ?? 5),
                    'unlock_summary' => $ch['unlockSummary'] ?? '',
                ];
                foreach (($ch['beats'] ?? []) as $sort => $beat) {
                    $beatRows[] = [
                        'id' => $beat['id'],
                        'chapter_number' => (int) $ch['chapterNumber'],
                        'trigger_day' => (int) $beat['triggerDay'],
                        'sort_order' => $sort,
                        'title' => $beat['title'],
                        'headline' => $beat['headline'],
                        'news_body' => $beat['newsBody'],
                        'lines_json' => json_encode($beat['lines'] ?? [], JSON_THROW_ON_ERROR),
                        'featured_order_json' => isset($beat['featuredOrder'])
                            ? json_encode($beat['featuredOrder'], JSON_THROW_ON_ERROR)
                            : null,
                    ];
                }
            }
            DB::table('chapters')->upsert($chapterRows, ['chapter_number']);
            foreach (array_chunk($beatRows, 50) as $chunk) {
                DB::table('story_beats')->upsert($chunk, ['id']);
            }

            DB::table('order_templates')->delete();
            $templateRows = [];
            foreach ($dialoguesData['orderTemplates'] ?? [] as $tpl) {
                $templateRows[] = [
                    'character_id' => $tpl['characterId'],
                    'min_day' => (int) ($tpl['minDay'] ?? 1),
                    'greeting' => $tpl['greeting'],
                    'order_line' => $tpl['orderLine'],
                    'clarify_line' => $tpl['clarifyLine'],
                    'hint_reply' => $tpl['hintReply'] ?? $tpl['clarifyLine'],
                    'perfect_reaction' => $tpl['perfectReaction'],
                    'acceptable_reaction' => $tpl['acceptableReaction'],
                    'failed_reaction' => $tpl['failedReaction'],
                    'pizzas_json' => json_encode($tpl['pizzas'] ?? [], JSON_THROW_ON_ERROR),
                ];
            }
            DB::table('order_templates')->insert($templateRows);

            $ingredientRows = [];
            foreach ($catalogs['ingredients'] ?? [] as $idx => $ing) {
                $ingredientRows[] = [
                    'id' => $ing['id'],
                    'name' => $ing['name'],
                    'short_name' => $ing['shortName'] ?? $ing['name'],
                    'description' => $ing['description'],
                    'cost_per_portion' => (int) $ing['costPerPortion'],
                    'standard_portion' => (int) ($ing['standardPortion'] ?? 6),
                    'unlock_level' => (int) $ing['unlockLevel'],
                    'unlock_chapter' => (int) $ing['unlockChapter'],
                    'asset_path' => $ing['assetPath'],
                    'buddy_coin_cost' => (int) $ing['buddyCoinCost'],
                    'buddy_gem_cost' => (int) $ing['buddyGemCost'],
                    'sort_order' => $idx,
                ];
            }
            DB::table('ingredients')->upsert($ingredientRows, ['id']);

            $recipeRows = [];
            foreach ($catalogs['recipes'] ?? [] as $idx => $rec) {
                $recipeRows[] = [
                    'id' => $rec['id'],
                    'name' => $rec['name'],
                    'description' => $rec['description'],
                    'dough' => $rec['dough'] ?? 'classic',
                    'sauce' => $rec['sauce'] ?? 'tomato',
                    'has_cheese' => (bool) ($rec['hasCheese'] ?? true),
                    'toppings_json' => json_encode($rec['toppings'] ?? [], JSON_THROW_ON_ERROR),
                    'default_slices' => (int) ($rec['defaultSlices'] ?? 6),
                    'base_price' => (int) $rec['basePrice'],
                    'unlock_level' => (int) ($rec['unlockLevel'] ?? 1),
                    'unlock_chapter' => (int) ($rec['unlockChapter'] ?? 1),
                    'sort_order' => $idx,
                ];
            }
            DB::table('recipes')->upsert($recipeRows, ['id']);

            $decorRows = [];
            foreach ($catalogs['decorItems'] ?? [] as $idx => $item) {
                $decorRows[] = [
                    'id' => $item['id'],
                    'name' => $item['name'],
                    'description' => $item['description'],
                    'slot' => $item['slot'],
                    'price_coins' => (int) $item['priceCoins'],
                    'price_gems' => (int) ($item['priceGems'] ?? 0),
                    'required_chapter' => (int) ($item['requiredChapter'] ?? 1),
                    'preview_asset' => $item['previewAsset'],
                    'scene_asset' => $item['sceneAsset'],
                    'frame_prefix' => $item['framePrefix'] ?? null,
                    'frame_count' => (int) ($item['frameCount'] ?? 1),
                    'tip_bonus_pct' => (float) ($item['tipBonusPct'] ?? 0),
                    'patience_bonus_pct' => (float) ($item['patienceBonusPct'] ?? 0),
                    'oven_speed_bonus_pct' => (float) ($item['ovenSpeedBonusPct'] ?? 0),
                    'xp_bonus_pct' => (float) ($item['xpBonusPct'] ?? 0),
                    'extra_guests' => (int) ($item['extraGuests'] ?? 0),
                    'buff_summary' => $item['buffSummary'],
                    'sort_order' => $idx,
                ];
            }
            foreach (array_chunk($decorRows, 50) as $chunk) {
                DB::table('decor_items')->upsert($chunk, ['id']);
            }

            $packRows = [];
            foreach ($catalogs['seasonalPacks'] ?? [] as $idx => $pack) {
                $packRows[] = [
                    'id' => $pack['id'],
                    'title' => $pack['title'],
                    'season_tag' => $pack['seasonTag'],
                    'description' => $pack['description'],
                    'decor_ids_json' => json_encode($pack['decorIds'] ?? [], JSON_THROW_ON_ERROR),
                    'discount_pct' => (float) ($pack['discountPct'] ?? 0.18),
                    'set_bonus_min_pieces' => (int) ($pack['setBonusMinPieces'] ?? 4),
                    'set_bonus_label' => $pack['setBonusLabel'],
                    'set_tip_bonus_pct' => (float) ($pack['setTipBonusPct'] ?? 0),
                    'set_patience_bonus_pct' => (float) ($pack['setPatienceBonusPct'] ?? 0),
                    'set_oven_speed_bonus_pct' => (float) ($pack['setOvenSpeedBonusPct'] ?? 0),
                    'set_xp_bonus_pct' => (float) ($pack['setXpBonusPct'] ?? 0),
                    'set_extra_guests' => (int) ($pack['setExtraGuests'] ?? 0),
                    'sort_order' => $idx,
                ];
            }
            DB::table('seasonal_packs')->upsert($packRows, ['id']);

            $upgradeRows = [];
            foreach ($catalogs['upgrades'] ?? [] as $idx => $upg) {
                $upgradeRows[] = [
                    'id' => $upg['id'],
                    'name' => $upg['name'],
                    'description' => $upg['description'],
                    'icon_asset' => $upg['iconAsset'],
                    'max_tier' => (int) $upg['maxTier'],
                    'tier_costs_json' => json_encode($upg['tierCosts'] ?? [], JSON_THROW_ON_ERROR),
                    'tier_benefits_json' => json_encode($upg['tierBenefits'] ?? [], JSON_THROW_ON_ERROR),
                    'sort_order' => $idx,
                ];
            }
            DB::table('upgrades')->upsert($upgradeRows, ['id']);

            $staffRows = [];
            foreach ($catalogs['staffMembers'] ?? [] as $idx => $st) {
                $staffRows[] = [
                    'id' => $st['id'],
                    'name' => $st['name'],
                    'title' => $st['title'],
                    'bio' => $st['bio'],
                    'role' => $st['role'],
                    'unlock_day' => (int) $st['unlockDay'],
                    'hire_coins' => (int) $st['hireCoins'],
                    'hire_gems' => (int) ($st['hireGems'] ?? 0),
                    'upgrade_costs_json' => json_encode($st['upgradeCosts'] ?? [], JSON_THROW_ON_ERROR),
                    'level_perks_json' => json_encode($st['levelPerks'] ?? [], JSON_THROW_ON_ERROR),
                    'asset_path' => $st['assetPath'],
                    'sort_order' => $idx,
                ];
            }
            DB::table('staff_members')->upsert($staffRows, ['id']);

            $achievementRows = [];
            foreach ($catalogs['achievements'] ?? [] as $idx => $ach) {
                $achievementRows[] = [
                    'id' => $ach['id'],
                    'title' => $ach['title'],
                    'description' => $ach['description'],
                    'stat_key' => $ach['statKey'],
                    'is_secret' => (bool) ($ach['isSecret'] ?? false),
                    'secret_hint' => $ach['secretHint'] ?? 'Discover this secret Maple Street milestone.',
                    'stages_json' => json_encode($ach['stages'] ?? [], JSON_THROW_ON_ERROR),
                    'sort_order' => $idx,
                ];
            }
            DB::table('achievements')->upsert($achievementRows, ['id']);
        });
    }
}
