<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        Schema::create('characters', function (Blueprint $table): void {
            $table->string('id', 64)->primary();
            $table->string('name', 80);
            $table->string('role', 120);
            $table->string('personality', 200);
            $table->text('bio');
            $table->string('favorite_recipe', 120);
            $table->string('voice_pitch', 16)->default('mid');
            $table->unsignedInteger('unlock_day')->default(1);
            $table->string('keepsake_id', 64)->nullable();
            $table->string('keepsake_title', 120)->nullable();
            $table->text('keepsake_description')->nullable();
            $table->string('keepsake_perk_label', 64)->nullable();
            $table->decimal('tip_bonus_pct', 5, 4)->default(0);
            $table->decimal('patience_bonus_pct', 5, 4)->default(0);
            $table->decimal('xp_bonus_pct', 5, 4)->default(0);
            $table->string('signature_id', 64)->nullable();
            $table->string('signature_name', 120)->nullable();
            $table->text('signature_order_line')->nullable();
            $table->text('signature_clarify_line')->nullable();
            $table->text('signature_perfect_line')->nullable();
            $table->json('signature_spec_json')->nullable();
        });

        Schema::create('chapters', function (Blueprint $table): void {
            $table->unsignedInteger('chapter_number')->primary();
            $table->string('title', 160);
            $table->text('summary');
            $table->unsignedInteger('start_day');
            $table->unsignedInteger('end_day');
            $table->unsignedInteger('reward_coins')->default(80);
            $table->unsignedInteger('reward_gems')->default(5);
            $table->text('unlock_summary')->nullable();
        });

        Schema::create('story_beats', function (Blueprint $table): void {
            $table->string('id', 80)->primary();
            $table->unsignedInteger('chapter_number')->index();
            $table->unsignedInteger('trigger_day')->index();
            $table->unsignedInteger('sort_order')->default(0);
            $table->string('title', 160);
            $table->string('headline', 200);
            $table->text('news_body');
            $table->json('lines_json');
            $table->json('featured_order_json')->nullable();

            $table->foreign('chapter_number')
                ->references('chapter_number')
                ->on('chapters')
                ->cascadeOnDelete();
        });

        Schema::create('order_templates', function (Blueprint $table): void {
            $table->id();
            $table->string('character_id', 64)->index();
            $table->unsignedInteger('min_day')->default(1);
            $table->text('greeting');
            $table->text('order_line');
            $table->text('clarify_line');
            $table->text('hint_reply');
            $table->text('perfect_reaction');
            $table->text('acceptable_reaction');
            $table->text('failed_reaction');
            $table->json('pizzas_json');

            $table->foreign('character_id')
                ->references('id')
                ->on('characters')
                ->cascadeOnDelete();
        });

        Schema::create('ingredients', function (Blueprint $table): void {
            $table->string('id', 64)->primary();
            $table->string('name', 80);
            $table->string('short_name', 60);
            $table->text('description');
            $table->unsignedInteger('cost_per_portion')->default(4);
            $table->unsignedInteger('standard_portion')->default(6);
            $table->unsignedInteger('unlock_level')->default(1);
            $table->unsignedInteger('unlock_chapter')->default(1);
            $table->string('asset_path', 200);
            $table->unsignedInteger('buddy_coin_cost')->default(288);
            $table->unsignedInteger('buddy_gem_cost')->default(3);
            $table->unsignedInteger('sort_order')->default(0);
        });

        Schema::create('recipes', function (Blueprint $table): void {
            $table->string('id', 64)->primary();
            $table->string('name', 120);
            $table->text('description');
            $table->string('dough', 32)->default('classic');
            $table->string('sauce', 32)->default('tomato');
            $table->boolean('has_cheese')->default(true);
            $table->json('toppings_json');
            $table->unsignedTinyInteger('default_slices')->default(6);
            $table->unsignedInteger('base_price')->default(15);
            $table->unsignedInteger('unlock_level')->default(1);
            $table->unsignedInteger('unlock_chapter')->default(1);
            $table->unsignedInteger('sort_order')->default(0);
        });

        Schema::create('decor_items', function (Blueprint $table): void {
            $table->string('id', 80)->primary();
            $table->string('name', 120);
            $table->text('description');
            $table->string('slot', 40)->index();
            $table->unsignedInteger('price_coins')->default(0);
            $table->unsignedInteger('price_gems')->default(0);
            $table->unsignedInteger('required_chapter')->default(1);
            $table->string('preview_asset', 200);
            $table->string('scene_asset', 200);
            $table->string('frame_prefix', 200)->nullable();
            $table->unsignedTinyInteger('frame_count')->default(1);
            $table->decimal('tip_bonus_pct', 5, 4)->default(0);
            $table->decimal('patience_bonus_pct', 5, 4)->default(0);
            $table->decimal('oven_speed_bonus_pct', 5, 4)->default(0);
            $table->decimal('xp_bonus_pct', 5, 4)->default(0);
            $table->unsignedTinyInteger('extra_guests')->default(0);
            $table->string('buff_summary', 160);
            $table->unsignedInteger('sort_order')->default(0);
        });

        Schema::create('seasonal_packs', function (Blueprint $table): void {
            $table->string('id', 64)->primary();
            $table->string('title', 120);
            $table->string('season_tag', 64);
            $table->text('description');
            $table->json('decor_ids_json');
            $table->decimal('discount_pct', 5, 4)->default(0.18);
            $table->unsignedTinyInteger('set_bonus_min_pieces')->default(4);
            $table->string('set_bonus_label', 120);
            $table->decimal('set_tip_bonus_pct', 5, 4)->default(0);
            $table->decimal('set_patience_bonus_pct', 5, 4)->default(0);
            $table->decimal('set_oven_speed_bonus_pct', 5, 4)->default(0);
            $table->decimal('set_xp_bonus_pct', 5, 4)->default(0);
            $table->unsignedTinyInteger('set_extra_guests')->default(0);
            $table->unsignedInteger('sort_order')->default(0);
        });

        Schema::create('upgrades', function (Blueprint $table): void {
            $table->string('id', 64)->primary();
            $table->string('name', 120);
            $table->text('description');
            $table->string('icon_asset', 200);
            $table->unsignedTinyInteger('max_tier')->default(3);
            $table->json('tier_costs_json');
            $table->json('tier_benefits_json');
            $table->unsignedInteger('sort_order')->default(0);
        });

        Schema::create('staff_members', function (Blueprint $table): void {
            $table->string('id', 64)->primary();
            $table->string('name', 80);
            $table->string('title', 120);
            $table->text('bio');
            $table->string('role', 40);
            $table->unsignedInteger('unlock_day')->default(1);
            $table->unsignedInteger('hire_coins')->default(500);
            $table->unsignedInteger('hire_gems')->default(0);
            $table->json('upgrade_costs_json');
            $table->json('level_perks_json');
            $table->string('asset_path', 200);
            $table->unsignedInteger('sort_order')->default(0);
        });

        Schema::create('achievements', function (Blueprint $table): void {
            $table->string('id', 64)->primary();
            $table->string('title', 120);
            $table->text('description');
            $table->string('stat_key', 64);
            $table->boolean('is_secret')->default(false);
            $table->string('secret_hint', 200)->nullable();
            $table->json('stages_json');
            $table->unsignedInteger('sort_order')->default(0);
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('achievements');
        Schema::dropIfExists('staff_members');
        Schema::dropIfExists('upgrades');
        Schema::dropIfExists('seasonal_packs');
        Schema::dropIfExists('decor_items');
        Schema::dropIfExists('recipes');
        Schema::dropIfExists('ingredients');
        Schema::dropIfExists('order_templates');
        Schema::dropIfExists('story_beats');
        Schema::dropIfExists('chapters');
        Schema::dropIfExists('characters');
    }
};
