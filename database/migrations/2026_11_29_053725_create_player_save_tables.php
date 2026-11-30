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
        Schema::create('player_profiles', function (Blueprint $table): void {
            $table->id();
            $table->string('device_token', 64)->unique();
            $table->foreignId('user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->unsignedTinyInteger('active_slot_number')->default(1);
            $table->string('transfer_code', 20)->nullable()->unique();
            $table->json('settings_json');
            $table->timestamp('last_seen_at')->nullable();
            $table->timestamps();
        });

        Schema::create('save_slots', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('player_profile_id')->constrained('player_profiles')->cascadeOnDelete();
            $table->unsignedTinyInteger('slot_number');
            $table->boolean('is_empty')->default(true);
            $table->boolean('has_started')->default(false);
            $table->string('player_name', 40)->default('');
            $table->string('pizzeria_name', 60)->default('');
            $table->boolean('profile_setup_done')->default(false);
            $table->unsignedInteger('current_day')->default(1);
            $table->integer('story_day_offset')->default(0);
            $table->unsignedInteger('current_chapter')->default(1);
            $table->unsignedInteger('coins')->default(55);
            $table->unsignedInteger('gems')->default(3);
            $table->unsignedInteger('chef_level')->default(1);
            $table->unsignedInteger('chef_xp')->default(0);
            $table->unsignedInteger('total_pizzas_served')->default(0);
            $table->unsignedInteger('total_orders_served')->default(0);
            $table->unsignedInteger('current_perfect_streak')->default(0);
            $table->unsignedInteger('best_perfect_streak')->default(0);
            $table->unsignedInteger('lifetime_coins_earned')->default(0);
            $table->unsignedInteger('zero_waste_days_streak')->default(0);
            $table->unsignedInteger('best_zero_waste_streak')->default(0);
            $table->unsignedInteger('fever_pies_served')->default(0);
            $table->unsignedInteger('fast_rush_orders')->default(0);
            $table->json('state_json');
            $table->timestamps();

            $table->unique(['player_profile_id', 'slot_number']);
        });

        Schema::create('save_slot_character_affinities', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('save_slot_id')->constrained('save_slots')->cascadeOnDelete();
            $table->string('character_id', 64);
            $table->unsignedSmallInteger('points')->default(0);
            $table->boolean('keepsake_unlocked')->default(false);
            $table->boolean('signature_unlocked')->default(false);

            $table->unique(['save_slot_id', 'character_id'], 'slot_char_unique');
            $table->foreign('character_id')->references('id')->on('characters')->cascadeOnDelete();
        });

        Schema::create('save_slot_decor', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('save_slot_id')->constrained('save_slots')->cascadeOnDelete();
            $table->string('decor_id', 80);
            $table->string('equipped_slot', 40)->nullable();

            $table->unique(['save_slot_id', 'decor_id'], 'slot_decor_unique');
            $table->foreign('decor_id')->references('id')->on('decor_items')->cascadeOnDelete();
        });

        Schema::create('save_slot_upgrades', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('save_slot_id')->constrained('save_slots')->cascadeOnDelete();
            $table->string('upgrade_id', 64);
            $table->unsignedTinyInteger('tier')->default(0);

            $table->unique(['save_slot_id', 'upgrade_id'], 'slot_upgrade_unique');
            $table->foreign('upgrade_id')->references('id')->on('upgrades')->cascadeOnDelete();
        });

        Schema::create('save_slot_staff', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('save_slot_id')->constrained('save_slots')->cascadeOnDelete();
            $table->string('staff_id', 64);
            $table->unsignedTinyInteger('level')->default(0);
            $table->boolean('on_shift')->default(false);

            $table->unique(['save_slot_id', 'staff_id'], 'slot_staff_unique');
            $table->foreign('staff_id')->references('id')->on('staff_members')->cascadeOnDelete();
        });

        Schema::create('save_slot_achievements', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('save_slot_id')->constrained('save_slots')->cascadeOnDelete();
            $table->string('achievement_id', 64);
            $table->unsignedTinyInteger('claimed_stage')->default(0);

            $table->unique(['save_slot_id', 'achievement_id'], 'slot_ach_unique');
            $table->foreign('achievement_id')->references('id')->on('achievements')->cascadeOnDelete();
        });

        Schema::create('daily_ledgers', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('save_slot_id')->constrained('save_slots')->cascadeOnDelete();
            $table->unsignedInteger('day');
            $table->unsignedInteger('orders_served')->default(0);
            $table->unsignedInteger('perfect_orders')->default(0);
            $table->unsignedInteger('sales_coins')->default(0);
            $table->unsignedInteger('tip_coins')->default(0);
            $table->unsignedInteger('ingredient_cost')->default(0);
            $table->unsignedInteger('rent_cost')->default(0);
            $table->unsignedInteger('xp_gained')->default(0);
            $table->unsignedInteger('tossed_pizzas')->default(0);
            $table->json('reviews_json');
            $table->timestamp('created_at')->useCurrent();

            $table->unique(['save_slot_id', 'day'], 'slot_day_unique');
        });

        Schema::create('event_logs', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('save_slot_id')->constrained('save_slots')->cascadeOnDelete();
            $table->string('event_type', 64)->index();
            $table->string('detail', 255)->default('');
            $table->timestamp('created_at')->useCurrent();
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('event_logs');
        Schema::dropIfExists('daily_ledgers');
        Schema::dropIfExists('save_slot_achievements');
        Schema::dropIfExists('save_slot_staff');
        Schema::dropIfExists('save_slot_upgrades');
        Schema::dropIfExists('save_slot_decor');
        Schema::dropIfExists('save_slot_character_affinities');
        Schema::dropIfExists('save_slots');
        Schema::dropIfExists('player_profiles');
    }
};
