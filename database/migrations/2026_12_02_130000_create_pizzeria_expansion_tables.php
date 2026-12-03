<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('side_items', function (Blueprint $table): void {
            $table->string('id', 64)->primary();
            $table->string('name', 100);
            $table->string('category', 24)->index();
            $table->text('description');
            $table->unsignedInteger('price_coins')->default(6);
            $table->unsignedTinyInteger('pantry_cost')->default(1);
            $table->unsignedSmallInteger('unlock_day')->default(2);
            $table->string('icon_asset', 190);
            $table->unsignedSmallInteger('sort_order')->default(0);
        });

        Schema::create('exterior_skins', function (Blueprint $table): void {
            $table->string('id', 80)->primary();
            $table->string('slot', 32)->index();
            $table->string('name', 120);
            $table->text('description');
            $table->unsignedInteger('price_coins')->default(0);
            $table->unsignedInteger('price_gems')->default(0);
            $table->unsignedTinyInteger('required_chapter')->default(1);
            $table->string('preview_asset', 190);
            $table->string('scene_asset', 190);
            $table->decimal('tip_bonus_pct', 5, 3)->default(0);
            $table->decimal('patience_bonus_pct', 5, 3)->default(0);
            $table->string('buff_summary', 160)->default('');
            $table->unsignedSmallInteger('sort_order')->default(0);
        });

        Schema::create('save_slot_exterior_skins', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('save_slot_id')->constrained('save_slots')->cascadeOnDelete();
            $table->string('exterior_skin_id', 80);
            $table->string('equipped_slot', 32)->nullable()->index();

            $table->unique(['save_slot_id', 'exterior_skin_id'], 'slot_exterior_skin_unique');
            $table->foreign('exterior_skin_id')->references('id')->on('exterior_skins')->cascadeOnDelete();
        });

        Schema::create('save_slot_garden_plots', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('save_slot_id')->constrained('save_slots')->cascadeOnDelete();
            $table->unsignedTinyInteger('plot_index');
            $table->string('crop_id', 32)->nullable();
            $table->unsignedTinyInteger('growth_stage')->default(0);
            $table->unsignedInteger('last_watered_day')->default(0);
            $table->timestamp('last_watered_at')->nullable();
            $table->unsignedInteger('harvest_count')->default(0);

            $table->unique(['save_slot_id', 'plot_index'], 'slot_garden_plot_unique');
        });

        Schema::create('daily_challenge_runs', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('user_id')->constrained('users')->cascadeOnDelete();
            $table->foreignId('save_slot_id')->constrained('save_slots')->cascadeOnDelete();
            $table->date('challenge_date')->index();
            $table->string('chef_name', 60)->default('Chef');
            $table->string('pizzeria_name', 80)->default('Cozy Crust');
            $table->unsignedInteger('score')->default(0)->index();
            $table->unsignedTinyInteger('pizzas_served')->default(0);
            $table->unsignedTinyInteger('perfect_orders')->default(0);
            $table->unsignedInteger('coins_earned')->default(0);
            $table->boolean('zero_waste')->default(true);
            $table->unsignedInteger('elapsed_seconds')->default(0);
            $table->boolean('reward_claimed')->default(false);
            $table->timestamps();

            $table->unique(['user_id', 'challenge_date'], 'user_daily_challenge_unique');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('daily_challenge_runs');
        Schema::dropIfExists('save_slot_garden_plots');
        Schema::dropIfExists('save_slot_exterior_skins');
        Schema::dropIfExists('exterior_skins');
        Schema::dropIfExists('side_items');
    }
};
