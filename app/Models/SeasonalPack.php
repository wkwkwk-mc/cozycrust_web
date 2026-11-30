<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class SeasonalPack extends Model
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
            'decor_ids_json' => 'array',
            'discount_pct' => 'float',
            'set_bonus_min_pieces' => 'integer',
            'set_tip_bonus_pct' => 'float',
            'set_patience_bonus_pct' => 'float',
            'set_oven_speed_bonus_pct' => 'float',
            'set_xp_bonus_pct' => 'float',
            'set_extra_guests' => 'integer',
            'sort_order' => 'integer',
        ];
    }
}
