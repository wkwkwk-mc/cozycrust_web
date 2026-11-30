<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class DecorItem extends Model
{
    public $incrementing = false;

    public $timestamps = false;

    protected $keyType = 'string';

    protected $guarded = [];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'price_coins' => 'integer',
            'price_gems' => 'integer',
            'required_chapter' => 'integer',
            'frame_count' => 'integer',
            'tip_bonus_pct' => 'float',
            'patience_bonus_pct' => 'float',
            'oven_speed_bonus_pct' => 'float',
            'xp_bonus_pct' => 'float',
            'extra_guests' => 'integer',
            'sort_order' => 'integer',
        ];
    }
}
