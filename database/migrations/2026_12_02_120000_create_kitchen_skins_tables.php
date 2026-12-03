<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('kitchen_skins', function (Blueprint $table): void {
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
            $table->decimal('oven_speed_bonus_pct', 5, 3)->default(0);
            $table->decimal('xp_bonus_pct', 5, 3)->default(0);
            $table->string('buff_summary', 160)->default('');
            $table->unsignedSmallInteger('sort_order')->default(0);
        });

        Schema::create('save_slot_kitchen_skins', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('save_slot_id')->constrained('save_slots')->cascadeOnDelete();
            $table->string('kitchen_skin_id', 80);
            $table->string('equipped_slot', 32)->nullable()->index();

            $table->unique(['save_slot_id', 'kitchen_skin_id'], 'slot_kitchen_skin_unique');
            $table->foreign('kitchen_skin_id')->references('id')->on('kitchen_skins')->cascadeOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('save_slot_kitchen_skins');
        Schema::dropIfExists('kitchen_skins');
    }
};
